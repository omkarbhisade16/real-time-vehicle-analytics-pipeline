import sys
import os
import queue
import threading
import logging
from datetime import datetime, timezone

import gi
gi.require_version("Gst", "1.0")
from gi.repository import GLib, Gst
import pyds
import psycopg2

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("DeepStreamPipeline")

# Configuration from environment
RTSP_URL = os.getenv("RTSP_URL", "rtsp://localhost:8554/live")
PG_HOST = os.getenv("PG_HOST", "localhost")
PG_PORT = int(os.getenv("PG_PORT", "5432"))
PG_DB = os.getenv("PG_DB", "vehicle_analytics")
PG_USER = os.getenv("PG_USER", "vision_user")
PG_PASSWORD = os.getenv("PG_PASSWORD", "vision_password")

# Thread-safe queue for non-blocking PostgreSQL writes
db_queue = queue.Queue()
counted_vehicle_ids = set()


def db_worker():
    """Background worker that consumes line-crossing events and writes to PostgreSQL."""
    conn = None
    while True:
        event = db_queue.get()
        if event is None:
            break
        try:
            if conn is None or conn.closed:
                conn = psycopg2.connect(
                    host=PG_HOST, port=PG_PORT, dbname=PG_DB, user=PG_USER, password=PG_PASSWORD
                )
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO vehicle_events (vehicle_id, vehicle_type, color, direction, detected_at)
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    (
                        event["vehicle_id"],
                        event["vehicle_type"],
                        event["color"],
                        event["direction"],
                        event["detected_at"],
                    ),
                )
            conn.commit()
            logger.info(
                f"Logged DB Event -> ID: {event['vehicle_id']} | Color: {event['color']} | Dir: {event['direction']}"
            )
        except Exception as exc:
            logger.error(f"Database insert failed: {exc}")
            if conn:
                conn.rollback()
        finally:
            db_queue.task_done()


def analytics_src_pad_buffer_probe(pad, info, u_data):
    """Extracts tracker ID, secondary color classifier label, and line-crossing triggers."""
    gst_buffer = info.get_buffer()
    if not gst_buffer:
        return Gst.PadProbeReturn.OK

    batch_meta = pyds.gst_buffer_get_nvds_batch_meta(hash(gst_buffer))
    l_frame = batch_meta.frame_meta_list

    while l_frame is not None:
        try:
            frame_meta = pyds.NvDsFrameMeta.cast(l_frame.data)
        except StopIteration:
            break

        l_obj = frame_meta.obj_meta_list
        while l_obj is not None:
            try:
                obj_meta = pyds.NvDsObjectMeta.cast(l_obj.data)
            except StopIteration:
                break

            track_id = obj_meta.object_id
            vehicle_color = "unknown"

            # Extract secondary classifier (color) output
            l_class = obj_meta.classifier_meta_list
            while l_class is not None:
                try:
                    class_meta = pyds.NvDsClassifierMeta.cast(l_class.data)
                except StopIteration:
                    break

                l_label = class_meta.label_info_list
                while l_label is not None:
                    try:
                        label_info = pyds.NvDsLabelInfo.cast(l_label.data)
                        if label_info.result_label:
                            vehicle_color = label_info.result_label.lower()
                    except StopIteration:
                        break
                    try:
                        l_label = l_label.next
                    except StopIteration:
                        break
                try:
                    l_class = l_class.next
                except StopIteration:
                    break

            # Inspect nvdsanalytics user metadata for line-crossing trigger
            l_user = obj_meta.obj_user_meta_list
            while l_user is not None:
                try:
                    user_meta = pyds.NvDsUserMeta.cast(l_user.data)
                except StopIteration:
                    break

                if user_meta.base_meta.meta_type == pyds.nvds_get_user_meta_type(
                    "NVIDIA.DSANALYTICSOBJ.USER_META"
                ):
                    analytics_meta = pyds.NvDsAnalyticsObjInfo.cast(user_meta.user_meta_data)
                    if analytics_meta.lcStatus and track_id not in counted_vehicle_ids:
                        counted_vehicle_ids.add(track_id)
                        direction = ",".join(analytics_meta.lcStatus)
                        db_queue.put(
                            {
                                "vehicle_id": int(track_id),
                                "vehicle_type": obj_meta.obj_label or "car",
                                "color": vehicle_color,
                                "direction": direction,
                                "detected_at": datetime.now(timezone.utc),
                            }
                        )
                try:
                    l_user = l_user.next
                except StopIteration:
                    break

            try:
                l_obj = l_obj.next
            except StopIteration:
                break

        try:
            l_frame = l_frame.next
        except StopIteration:
            break

    return Gst.PadProbeReturn.OK


def build_pipeline():
    Gst.init(None)
    pipeline = Gst.Pipeline()

    source = Gst.ElementFactory.make("rtspsrc", "rtsp-source")
    source.set_property("location", RTSP_URL)
    source.set_property("latency", 100)

    depay = Gst.ElementFactory.make("rtph264depay", "rtp-depay")
    parse = Gst.ElementFactory.make("h264parse", "h264-parse")
    decoder = Gst.ElementFactory.make("nvv4l2decoder", "hw-decoder")

    streammux = Gst.ElementFactory.make("nvstreammux", "stream-muxer")
    streammux.set_property("width", 1280)
    streammux.set_property("height", 720)
    streammux.set_property("batch-size", 1)
    streammux.set_property("batched-push-timeout", 40000)

    pgie = Gst.ElementFactory.make("nvinfer", "primary-vehicle-detector")
    pgie.set_property("config-file-path", "configs/pgie_vehicle_config.txt")

    tracker = Gst.ElementFactory.make("nvtracker", "nvdcf-tracker")
    tracker.set_property("ll-lib-file", "/opt/nvidia/deepstream/deepstream/lib/libnvds_nvmultiobjecttracker.so")
    tracker.set_property("ll-config-file", "/opt/nvidia/deepstream/deepstream/samples/configs/deepstream-app/config_tracker_NvDCF_perf.yml")
    tracker.set_property("tracker-width", 640)
    tracker.set_property("tracker-height", 384)

    sgie = Gst.ElementFactory.make("nvinfer", "secondary-color-classifier")
    sgie.set_property("config-file-path", "configs/sgie_color_config.txt")

    analytics = Gst.ElementFactory.make("nvdsanalytics", "line-crossing-analytics")
    analytics.set_property("config-file", "configs/nvdsanalytics_config.txt")

    nvvidconv = Gst.ElementFactory.make("nvvideoconvert", "nvvideo-converter")
    nvosd = Gst.ElementFactory.make("nvdsosd", "on-screen-display")
    sink = Gst.ElementFactory.make("fakesink", "fake-sink")

    elements = [source, depay, parse, decoder, streammux, pgie, tracker, sgie, analytics, nvvidconv, nvosd, sink]
    if not all(elements):
        raise RuntimeError("Failed to create one or more GStreamer/DeepStream elements.")

    for el in elements:
        pipeline.add(el)

    def on_pad_added(src, new_pad):
        sink_pad = depay.get_static_pad("sink")
        if not sink_pad.is_linked():
            new_pad.link(sink_pad)

    source.connect("pad-added", on_pad_added)
    depay.link(parse)
    parse.link(decoder)

    sinkpad = streammux.get_request_pad("sink_0")
    srcpad = decoder.get_static_pad("src")
    srcpad.link(sinkpad)

    streammux.link(pgie)
    pgie.link(tracker)
    tracker.link(sgie)
    sgie.link(analytics)
    analytics.link(nvvidconv)
    nvvidconv.link(nvosd)
    nvosd.link(sink)

    analytics_src_pad = analytics.get_static_pad("src")
    analytics_src_pad.add_probe(Gst.PadProbeType.BUFFER, analytics_src_pad_buffer_probe, None)

    return pipeline


def main():
    worker = threading.Thread(target=db_worker, daemon=True)
    worker.start()

    pipeline = build_pipeline()
    loop = GLib.MainLoop()

    pipeline.set_state(Gst.State.PLAYING)
    logger.info(f"DeepStream pipeline started. Listening on {RTSP_URL}")
    try:
        loop.run()
    except KeyboardInterrupt:
        logger.info("Stopping pipeline...")
    finally:
        pipeline.set_state(Gst.State.NULL)
        db_queue.put(None)
        worker.join(timeout=3)


if __name__ == "__main__":
    main()