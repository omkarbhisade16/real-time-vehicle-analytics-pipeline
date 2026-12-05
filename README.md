# Real-Time Vehicle Analytics Pipeline

An end-to-end computer vision and streaming analytics pipeline built with **MediaMTX**, **NVIDIA DeepStream SDK**, **PostgreSQL**, **FastAPI**, and **React.js**. The system ingests live RTSP traffic streams, detects vehicles, tracks unique IDs, classifies vehicle colors using a secondary inference engine, counts virtual line crossings, and visualizes live metrics on a web dashboard.

## System Architecture

- **Ingestion:** FFmpeg pushes live/looped traffic video to **MediaMTX** (`rtsp://localhost:8554/live`).
- **Vision Engine:** **NVIDIA DeepStream** runs `nvstreammux` -> Primary GIE (`TrafficCamNet`) -> `nvtracker` (`NvDCF`) -> Secondary GIE (`CarColor`) -> `nvdsanalytics` (Virtual Line Crossing).
- **Persistence:** A non-blocking Python background worker writes line-crossing events into **PostgreSQL** (`vehicle_events`).
- **Visualization:** **FastAPI** exposes `/api/analytics` to a live-polling **React.js** dashboard.

## Prerequisites
- NVIDIA GPU with CUDA & TensorRT drivers (`nvidia-smi`)
- NVIDIA DeepStream SDK 6.x / 7.x (`pyds` Python bindings)
- Docker & Docker Compose
- FFmpeg & VLC Media Player
- Python 3.10+ & Node.js 18+

## Execution Steps

1. **Start MediaMTX & PostgreSQL:**
   ```bash
   docker compose up -d