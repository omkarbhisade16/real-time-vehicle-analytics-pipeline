import React, { useEffect, useState } from "react";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000/api/analytics";

export default function App() {
  const [data, setData] = useState({
    total_vehicles: 0,
    color_breakdown: [],
    recent_events: [],
  });
  const [error, setError] = useState(null);

  const fetchAnalytics = async () => {
    try {
      const res = await fetch(API_URL);
      if (!res.ok) throw new Error("Failed to fetch analytics");
      const json = await res.json();
      setData(json);
      setError(null);
    } catch (err) {
      setError("Connecting to backend API...");
    }
  };

  useEffect(() => {
    fetchAnalytics();
    const interval = setInterval(fetchAnalytics, 2000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div style={{ fontFamily: "system-ui, sans-serif", maxWidth: "1100px", margin: "0 auto", padding: "24px", backgroundColor: "#0f172a", color: "#f8fafc", minHeight: "100vh" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #1e293b", paddingBottom: "16px", marginBottom: "24px" }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "24px" }}>Real-Time Vehicle Analytics Dashboard</h1>
          <p style={{ margin: "4px 0 0", color: "#94a3b8", fontSize: "14px" }}>NVIDIA DeepStream • MediaMTX • PostgreSQL</p>
        </div>
        <span style={{ backgroundColor: error ? "#7f1d1d" : "#064e3b", color: error ? "#fecaca" : "#6ee7b7", padding: "6px 12px", borderRadius: "999px", fontSize: "13px", fontWeight: 600 }}>
          {error || "● LIVE STREAMING"}
        </span>
      </header>

      {/* Metrics Row */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "16px", marginBottom: "28px" }}>
        <div style={{ backgroundColor: "#1e293b", padding: "20px", borderRadius: "12px", border: "1px solid #334155" }}>
          <div style={{ color: "#94a3b8", fontSize: "13px", textTransform: "uppercase" }}>Total Vehicles Counted</div>
          <div style={{ fontSize: "36px", fontWeight: 700, marginTop: "8px", color: "#38bdf8" }}>{data.total_vehicles}</div>
        </div>

        {data.color_breakdown.map((item) => (
          <div key={item.color} style={{ backgroundColor: "#1e293b", padding: "20px", borderRadius: "12px", border: "1px solid #334155" }}>
            <div style={{ color: "#94a3b8", fontSize: "13px", textTransform: "uppercase" }}>{item.color} Vehicles</div>
            <div style={{ fontSize: "32px", fontWeight: 700, marginTop: "8px" }}>{item.count}</div>
          </div>
        ))}
      </div>

      {/* Recent Detections Table */}
      <div style={{ backgroundColor: "#1e293b", borderRadius: "12px", border: "1px solid #334155", overflow: "hidden" }}>
        <div style={{ padding: "16px 20px", borderBottom: "1px solid #334155", fontWeight: 600 }}>
          Recent Line-Crossing Detections
        </div>
        <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
          <thead>
            <tr style={{ backgroundColor: "#0f172a", color: "#94a3b8", fontSize: "13px" }}>
              <th style={{ padding: "12px 20px" }}>Event ID</th>
              <th style={{ padding: "12px 20px" }}>Tracker ID</th>
              <th style={{ padding: "12px 20px" }}>Color</th>
              <th style={{ padding: "12px 20px" }}>Direction</th>
              <th style={{ padding: "12px 20px" }}>Timestamp (UTC)</th>
            </tr>
          </thead>
          <tbody>
            {data.recent_events.length === 0 ? (
              <tr>
                <td colSpan="5" style={{ padding: "24px", textAlign: "center", color: "#64748b" }}>
                  Waiting for vehicle line-crossing events...
                </td>
              </tr>
            ) : (
              data.recent_events.map((ev) => (
                <tr key={ev.id} style={{ borderTop: "1px solid #334155", fontSize: "14px" }}>
                  <td style={{ padding: "12px 20px" }}>#{ev.id}</td>
                  <td style={{ padding: "12px 20px", fontWeight: 600 }}>VEH-{ev.vehicle_id}</td>
                  <td style={{ padding: "12px 20px", textTransform: "capitalize" }}>{ev.color}</td>
                  <td style={{ padding: "12px 20px" }}>{ev.direction}</td>
                  <td style={{ padding: "12px 20px", color: "#94a3b8" }}>
                    {new Date(ev.detected_at).toLocaleTimeString()}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}