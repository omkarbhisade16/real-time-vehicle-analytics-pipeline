import React, { useEffect, useState } from "react";

export default function App() {
  const [data, setData] = useState({ total_vehicles: 0, by_color: [], recent_events: [] });
  const [status, setStatus] = useState("Connecting...");
  const [uploading, setUploading] = useState(false);
  const [activeVideo, setActiveVideo] = useState("");

  const fetchAnalytics = async () => {
    try {
      const res = await fetch("http://localhost:8000/api/analytics");
      if (!res.ok) throw new Error("API error");
      const json = await res.json();
      setData(json);
      setStatus("LIVE STREAMING");
    } catch {
      setStatus("Connecting to backend API...");
    }
  };

  useEffect(() => {
    fetchAnalytics();
    const id = setInterval(fetchAnalytics, 2000);
    return () => clearInterval(id);
  }, []);

  const handleVideoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setActiveVideo(file.name);
    const formData = new FormData();
    formData.append("file", file);
    try {
      await fetch("http://localhost:8000/api/upload-video", { method: "POST", body: formData });
      await fetchAnalytics();
    } catch (err) {
      console.error(err);
    } finally {
      setUploading(false);
    }
  };

  const isLive = status === "LIVE STREAMING";

  return (
    <div style={{ minHeight: "100vh", background: "#0f172a", color: "#f8fafc", fontFamily: "system-ui, sans-serif", padding: "32px" }}>
      <div style={{ maxWidth: "1100px", margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "16px", marginBottom: "28px" }}>
          <div>
            <h1 style={{ margin: 0, fontSize: "26px" }}>Real-Time Vehicle Analytics Dashboard</h1>
            <p style={{ margin: "4px 0 0", color: "#94a3b8", fontSize: "14px" }}>
              NVIDIA DeepStream | MediaMTX | PostgreSQL {activeVideo ? `| File: ${activeVideo}` : ""}
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <label style={{
              background: uploading ? "#334155" : "#2563eb",
              color: "#fff",
              padding: "10px 18px",
              borderRadius: "8px",
              cursor: uploading ? "wait" : "pointer",
              fontWeight: 600,
              fontSize: "14px"
            }}>
              {uploading ? "Analyzing Video..." : "Upload Traffic Video (.mp4)"}
              <input type="file" accept="video/mp4,video/*" onChange={handleVideoUpload} disabled={uploading} style={{ display: "none" }} />
            </label>

            <span style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              padding: "8px 14px",
              borderRadius: "999px",
              fontSize: "12px",
              fontWeight: 700,
              background: isLive ? "rgba(16,185,129,0.15)" : "rgba(239,68,68,0.15)",
              color: isLive ? "#34d399" : "#f87171",
              border: `1px solid ${isLive ? "#10b981" : "#ef4444"}`
            }}>
              <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: isLive ? "#10b981" : "#ef4444" }} />
              {status}
            </span>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "16px", marginBottom: "28px" }}>
          <div style={{ background: "#1e293b", padding: "20px", borderRadius: "12px", border: "1px solid #334155" }}>
            <div style={{ color: "#94a3b8", fontSize: "12px", fontWeight: 700 }}>TOTAL VEHICLES COUNTED</div>
            <div style={{ fontSize: "36px", fontWeight: 800, color: "#38bdf8", marginTop: "6px" }}>{data.total_vehicles}</div>
          </div>
          {data.by_color.map((item) => (
            <div key={item.color} style={{ background: "#1e293b", padding: "20px", borderRadius: "12px", border: "1px solid #334155" }}>
              <div style={{ color: "#94a3b8", fontSize: "12px", fontWeight: 700, textTransform: "uppercase" }}>{item.color} VEHICLES</div>
              <div style={{ fontSize: "36px", fontWeight: 800, color: "#f8fafc", marginTop: "6px" }}>{item.count}</div>
            </div>
          ))}
        </div>

        <div style={{ background: "#1e293b", borderRadius: "12px", border: "1px solid #334155", overflow: "hidden" }}>
          <div style={{ padding: "16px 20px", borderBottom: "1px solid #334155", fontWeight: 700 }}>Recent Line-Crossing Detections</div>
          <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
            <thead>
              <tr style={{ background: "#0f172a", color: "#94a3b8", fontSize: "12px" }}>
                <th style={{ padding: "12px 20px" }}>Event ID</th>
                <th style={{ padding: "12px 20px" }}>Tracker ID</th>
                <th style={{ padding: "12px 20px" }}>Type</th>
                <th style={{ padding: "12px 20px" }}>Color</th>
                <th style={{ padding: "12px 20px" }}>Direction</th>
                <th style={{ padding: "12px 20px" }}>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {data.recent_events.map((ev) => (
                <tr key={ev.id} style={{ borderTop: "1px solid #334155", fontSize: "14px" }}>
                  <td style={{ padding: "12px 20px", color: "#94a3b8" }}>#{ev.id}</td>
                  <td style={{ padding: "12px 20px", fontWeight: 700, color: "#38bdf8" }}>VEH-{ev.vehicle_id}</td>
                  <td style={{ padding: "12px 20px", textTransform: "capitalize" }}>{ev.vehicle_type}</td>
                  <td style={{ padding: "12px 20px", textTransform: "capitalize" }}>{ev.color}</td>
                  <td style={{ padding: "12px 20px" }}>{ev.direction}</td>
                  <td style={{ padding: "12px 20px", color: "#94a3b8" }}>{new Date(ev.detected_at).toLocaleTimeString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
