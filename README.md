# Real-Time Vehicle Analytics Pipeline

An end-to-end computer vision and streaming analytics pipeline built with **MediaMTX**, **NVIDIA DeepStream SDK**, **YOLOv8 / OpenCV**, **PostgreSQL**, **FastAPI**, and **React.js**. The system ingests RTSP traffic streams or uploaded `.mp4` traffic videos, detects vehicles, tracks unique IDs, classifies vehicle colors, counts virtual line crossings, and visualizes live metrics on a web dashboard.

## System Architecture

- **Ingestion:** FFmpeg pushes live/looped traffic video to **MediaMTX** (`rtsp://localhost:8554/live`), or users upload `.mp4` traffic videos directly via the dashboard (`POST /api/upload-video`).
- **Vision & Tracking Engine:**
  - **Production GPU Pipeline (`deepstream_app/`):** **NVIDIA DeepStream** runs `nvstreammux` -> Primary GIE (`TrafficCamNet`) -> `nvtracker` (`NvDCF`) -> Secondary GIE (`CarColor`) -> `nvdsanalytics` (Virtual Line Crossing).
  - **Interactive Inference Engine (`backend/app.py`):** **YOLOv8** multi-object tracker with inner-crop HSV color classification (`Silver`, `Blue`, `White`, `Gray`, `Red`, `Black`, `Yellow`) and virtual line-crossing event detection.
- **Persistence:** Writes structured line-crossing events (`vehicle_id`, `vehicle_type`, `color`, `direction`, `detected_at`) into **PostgreSQL** (`vehicle_events`).
- **Visualization:** **FastAPI** exposes `/api/analytics` and `/api/upload-video` to a live-polling **React.js** dashboard (`http://localhost:5173`).

## Quick Start

1. **Start MediaMTX & PostgreSQL:**
   ```bash
   docker compose up -d
cd backend
pip install -r requirements.txt
uvicorn app:app --host 0.0.0.0 --port 8000 --reload
