import os
import shutil
import cv2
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
    inner = crop[int(ch * 0.30):int(ch * 0.70), int(cw * 0.30):int(cw * 0.70)]
    if inner.size == 0:
        inner = crop
    hsv = cv2.cvtColor(inner, cv2.COLOR_BGR2HSV)
    h_med, s_med, v_med = np.median(hsv[:, :, 0]), np.median(hsv[:, :, 1]), np.median(hsv[:, :, 2])
    if v_med < 60:
        return "black"
    if s_med < 45:
        return "white" if v_med > 165 else "silver"
    if h_med < 12 or h_med > 165:
        return "red"
    if 15 <= h_med <= 35:
        return "yellow"
    if 90 <= h_med <= 135:
        return "blue"
    return "gray"

def get_direction_and_lane(px, py, cx, cy, frame_w):
    dx, dy = cx - px, cy - py
    # Determine dominant movement axis (Vertical vs Horizontal road flow)
    if abs(dy) >= abs(dx):
        flow = "Incoming (Entry)" if dy > 0 else "Outgoing (Exit)"
    else:
        flow = "Eastbound (Right)" if dx > 0 else "Westbound (Left)"

    # Determine highway lane (L1, L2, L3)
    if cx < frame_w / 3:
        lane = "L1"
    elif cx < (2 * frame_w) / 3:
        lane = "L2"
    else:
        lane = "L3"
    return f"{flow} • {lane}"

@app.get("/api/analytics")
def get_analytics():
    conn = get_db()
    cur = conn.cursor()
    cur.execute("SELECT COUNT(*) AS total FROM vehicle_events;")
    total = cur.fetchone()["total"]
    cur.execute("SELECT color, COUNT(*) AS count FROM vehicle_events GROUP BY color ORDER BY count DESC;")
    by_color = cur.fetchall()
    cur.execute("SELECT id, vehicle_id, vehicle_type, color, direction, detected_at FROM vehicle_events ORDER BY id DESC LIMIT 50;")
    recent = cur.fetchall()
    cur.close()
    conn.close()
    return {"total_vehicles": total, "by_color": by_color, "recent_events": recent}

@app.post("/api/upload-video")
async def upload_and_analyze(file: UploadFile = File(...)):
    input_path = os.path.join("uploads", file.filename)
    base_name = os.path.splitext(file.filename)[0]
    output_filename = f"annotated_{base_name}.webm"
    output_path = os.path.join("uploads", output_filename)

    with open(input_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    cap = cv2.VideoCapture(input_path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    w, h = 960, 540
    out = cv2.VideoWriter(output_path, cv2.VideoWriter_fourcc(*"vp80"), fps, (w, h))

    LINE_Y = int(h * 0.55)
    first_pos = {}
    counted_ids = set()
    events = []

    while cap.isOpened():
        ret, frame = cap.read()
        if not ret:
            break
        frame_resized = cv2.resize(frame, (w, h))
        cv2.line(frame_resized, (0, LINE_Y), (w, LINE_Y), (0, 255, 255), 2)

        results = model.track(frame_resized, persist=True, classes=[2, 3, 5, 7], conf=0.20, verbose=False)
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
                    if abs(cx - fx) > 12 or abs(cy - fy) > 12:
                        counted_ids.add(track_id)
                        direction_label = get_direction_and_lane(fx, fy, cx, cy, w)
                        events.append((track_id, v_type, color, direction_label))

                box_col = (0, 255, 0) if track_id in counted_ids else (255, 180, 0)
                cv2.rectangle(frame_resized, (x1, y1), (x2, y2), box_col, 2)
                cv2.putText(frame_resized, f"VEH-{track_id} | {v_type} | {color.upper()}", (x1, max(20, y1 - 8)),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.5, box_col, 2)

        out.write(frame_resized)

    cap.release()
    out.release()

    conn = get_db()
    cur = conn.cursor()
    cur.execute("TRUNCATE TABLE vehicle_events RESTART IDENTITY;")
    for vid, vt, col, dir_ in events:
        cur.execute(
            "INSERT INTO vehicle_events (vehicle_id, vehicle_type, color, direction) VALUES (%s, %s, %s, %s);",
            (vid, vt, col, dir_),
        )
    conn.commit()
    cur.close()
    conn.close()

    return {"filename": file.filename, "detected_count": len(events), "video_url": f"http://localhost:8000/videos/{output_filename}"}
