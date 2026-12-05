import os
import shutil
import cv2
import imageio
import numpy as np
import psycopg2
from psycopg2.extras import RealDictCursor
from fastapi import FastAPI, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from ultralytics import YOLO

app = FastAPI(title="Elansol Vehicle Analytics API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

os.makedirs("uploads", exist_ok=True)
app.mount("/videos", StaticFiles(directory="uploads"), name="videos")

DB_CONFIG = {
    "host": "localhost",
    "port": 5432,
    "dbname": "vehicle_analytics",
    "user": "vision_user",
    "password": "vision_password",
}

model = YOLO("yolov8n.pt")
VEHICLE_CLASSES = {2: "car", 3: "motorcycle", 5: "bus", 7: "truck"}

def get_db():
    return psycopg2.connect(**DB_CONFIG, cursor_factory=RealDictCursor)

def classify_color(crop):
    if crop.size == 0:
        return "silver"
    ch, cw = crop.shape[:2]
    body = crop[int(ch * 0.10):int(ch * 0.90), int(cw * 0.10):int(cw * 0.90)]
    if body.size == 0:
        body = crop

    hsv = cv2.cvtColor(body, cv2.COLOR_BGR2HSV)
    h, s, v = hsv[:, :, 0], hsv[:, :, 1], hsv[:, :, 2]

    chromatic = (s > 50) & (v > 45)
    if np.mean(chromatic) > 0.10:
        h_chrom = h[chromatic]
        red_ratio = np.mean((h_chrom <= 16) | (h_chrom >= 160))
        yellow_ratio = np.mean((h_chrom >= 17) & (h_chrom <= 35))
        blue_ratio = np.mean((h_chrom >= 98) & (h_chrom <= 135))

        scores = {"red": red_ratio, "yellow": yellow_ratio, "blue": blue_ratio}
        best_color, best_score = max(scores.items(), key=lambda x: x[1])
        if best_score > 0.18:
            return best_color

    v_med = np.median(v)
    s_med = np.median(s)
    if v_med < 65:
        return "black"
    if s_med < 45 and v_med > 165:
        return "white"
    if v_med > 120:
        return "silver"
    return "gray"

def get_direction_and_lane(px, py, cx, cy, frame_w):
    dx, dy = cx - px, cy - py
    if abs(dy) >= abs(dx):
        flow = "Incoming (Entry)" if dy > 0 else "Outgoing (Exit)"
    else:
        flow = "Eastbound (Right)" if dx > 0 else "Westbound (Left)"

    if cx < frame_w / 3:
        lane = "Lane 1 (Left)"
    elif cx < (2 * frame_w) / 3:
        lane = "Lane 2 (Center)"
    else:
        lane = "Lane 3 (Right)"
    return flow, lane

@app.get("/api/analytics")
def get_analytics():
    conn = get_db()
    cur = conn.cursor()
    cur.execute("SELECT COUNT(*) AS total FROM vehicle_events;")
    total = cur.fetchone()["total"]
    cur.execute("SELECT color, COUNT(*) AS count FROM vehicle_events GROUP BY color ORDER BY count DESC;")
    by_color = cur.fetchall()
    cur.execute("SELECT id, vehicle_id, vehicle_type, color, direction, lane, detected_at FROM vehicle_events ORDER BY id DESC LIMIT 50;")
    recent = cur.fetchall()
    cur.close()
    conn.close()
    return {"total_vehicles": total, "by_color": by_color, "recent_events": recent}

@app.post("/api/upload-video")
async def upload_and_analyze(file: UploadFile = File(...)):
    input_path = os.path.join("uploads", file.filename)
    base_name = os.path.splitext(file.filename)[0]
    output_filename = f"annotated_{base_name}.mp4"
    output_path = os.path.join("uploads", output_filename)

    with open(input_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    cap = cv2.VideoCapture(input_path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    w, h = 640, 368
    writer = imageio.get_writer(output_path, fps=fps / 2, codec="libx264", quality=6)

    LINE_Y = int(h * 0.55)
    first_pos = {}
    counted_ids = set()
    events = []
    frame_idx = 0

    while cap.isOpened():
        ret, frame = cap.read()
        if not ret:
            break
        frame_idx += 1
        if frame_idx % 2 != 0:
            continue

        frame_resized = cv2.resize(frame, (w, h))
        results = model.track(frame_resized, persist=True, imgsz=640, classes=[2, 3, 5, 7], conf=0.08, verbose=False)
        cv2.line(frame_resized, (0, LINE_Y), (w, LINE_Y), (0, 255, 255), 2)

        if results[0].boxes is not None:
            boxes = results[0].boxes.xyxy.cpu().numpy()
            clss = results[0].boxes.cls.int().cpu().tolist()
            ids = results[0].boxes.id.int().cpu().tolist() if results[0].boxes.id is not None else list(range(1, len(boxes) + 1))

            for box, track_id, cls_id in zip(boxes, ids, clss):
                x1, y1, x2, y2 = map(int, box)
                cx, cy = (x1 + x2) // 2, (y1 + y2) // 2
                crop = frame_resized[max(0, y1):max(1, y2), max(0, x1):max(1, x2)]
                color = classify_color(crop)
                v_type = VEHICLE_CLASSES.get(cls_id, "car")

                if track_id not in first_pos:
                    first_pos[track_id] = (cx, cy)
                elif track_id not in counted_ids:
                    fx, fy = first_pos[track_id]
                    if abs(cx - fx) > 2 or abs(cy - fy) > 2:
                        counted_ids.add(track_id)
                        flow_label, lane_label = get_direction_and_lane(fx, fy, cx, cy, w)
                        events.append((track_id, v_type, color, flow_label, lane_label))

                box_col = (0, 255, 0) if track_id in counted_ids else (255, 180, 0)
                cv2.rectangle(frame_resized, (x1, y1), (x2, y2), box_col, 2)
                cv2.putText(frame_resized, f"VEH-{track_id} | {v_type} | {color.upper()}", (x1, max(20, y1 - 8)),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.45, box_col, 2)

        writer.append_data(cv2.cvtColor(frame_resized, cv2.COLOR_BGR2RGB))

    cap.release()
    writer.close()

    conn = get_db()
    cur = conn.cursor()
    cur.execute("TRUNCATE TABLE vehicle_events RESTART IDENTITY;")
    for vid, vt, col, dir_, lane_ in events:
        cur.execute(
            "INSERT INTO vehicle_events (vehicle_id, vehicle_type, color, direction, lane) VALUES (%s, %s, %s, %s, %s);",
            (vid, vt, col, dir_, lane_),
        )
    conn.commit()
    cur.close()
    conn.close()

    return {"filename": file.filename, "detected_count": len(events), "video_url": f"http://localhost:8000/videos/{output_filename}"}
