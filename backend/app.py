import os
import psycopg2
from psycopg2.extras import RealDictCursor
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="Elansol Vehicle Analytics API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

PG_HOST = os.getenv("PG_HOST", "localhost")
PG_PORT = int(os.getenv("PG_PORT", "5432"))
PG_DB = os.getenv("PG_DB", "vehicle_analytics")
PG_USER = os.getenv("PG_USER", "vision_user")
PG_PASSWORD = os.getenv("PG_PASSWORD", "vision_password")


def get_db_connection():
    return psycopg2.connect(
        host=PG_HOST,
        port=PG_PORT,
        dbname=PG_DB,
        user=PG_USER,
        password=PG_PASSWORD,
        cursor_factory=RealDictCursor,
    )


@app.get("/api/analytics")
def get_analytics():
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            # Total count
            cur.execute("SELECT COUNT(*) AS total FROM vehicle_events;")
            total = cur.fetchone()["total"]

            # Color breakdown
            cur.execute(
                """
                SELECT color, COUNT(*) AS count
                FROM vehicle_events
                GROUP BY color
                ORDER BY count DESC;
                """
            )
            by_color = cur.fetchall()

            # Latest 15 events
            cur.execute(
                """
                SELECT id, vehicle_id, vehicle_type, color, direction, detected_at
                FROM vehicle_events
                ORDER BY detected_at DESC
                LIMIT 15;
                """
            )
            recent_events = cur.fetchall()

        return {
            "total_vehicles": total,
            "color_breakdown": by_color,
            "recent_events": recent_events,
        }
    finally:
        conn.close()