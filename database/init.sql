CREATE TABLE IF NOT EXISTS vehicle_events (
    id SERIAL PRIMARY KEY,
    vehicle_id INT NOT NULL,
    vehicle_type VARCHAR(50) DEFAULT 'vehicle',
    color VARCHAR(50) NOT NULL,
    direction VARCHAR(50) NOT NULL,
    detected_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_detected_at ON vehicle_events(detected_at DESC);
CREATE INDEX idx_color ON vehicle_events(color);