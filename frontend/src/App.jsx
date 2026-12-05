import React, { useEffect, useState } from "react";

export default function App() {
  const [data, setData] = useState({ total_vehicles: 0, by_color: [], recent_events: [] });
  const [status, setStatus] = useState("Connecting...");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [stageText, setStageText] = useState("");
  const [activeVideo, setActiveVideo] = useState("");
  const [annotatedUrl, setAnnotatedUrl] = useState("");
  const [colorFilter, setColorFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [laneFilter, setLaneFilter] = useState("all");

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

  const handleVideoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setUploadProgress(0);
    setAnnotatedUrl("");
    setActiveVideo(file.name);
    const totalMB = (file.size / (1024 * 1024)).toFixed(1);
    setStageText(`Uploading: 0% (0.0 / ${totalMB} MB)`);

    const formData = new FormData();
    formData.append("file", file);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "http://localhost:8000/api/upload-video", true);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        const pct = Math.round((event.loaded / event.total) * 100);
        const loadedMB = (event.loaded / (1024 * 1024)).toFixed(1);
        setUploadProgress(pct);
        if (pct < 100) {
          setStageText(`Uploading: ${pct}% (${loadedMB} / ${totalMB} MB)`);
        } else {
          setStageText("100% Uploaded — Analyzing Vehicles with YOLOv8...");
        }
      }
    };

    xhr.onload = async () => {
      try {
        const result = JSON.parse(xhr.responseText);
        await fetchAnalytics();
        if (result.video_url) {
          setAnnotatedUrl(`${result.video_url}?t=${Date.now()}`);
        }
        setStageText(`Completed: ${result.detected_count ?? 0} vehicles detected in ${file.name}`);
      } catch {
        setStageText("Analysis complete!");
      } finally {
        setUploading(false);
      }
    };

    xhr.onerror = () => {
      setStageText("Upload failed. Check backend server.");
      setUploading(false);
    };

    xhr.send(formData);
  };

  const filteredEvents = data.recent_events.filter((ev) => {
    const matchColor = colorFilter === "all" || ev.color?.toLowerCase() === colorFilter;
    const matchType = typeFilter === "all" || ev.vehicle_type?.toLowerCase() === typeFilter;
    const matchLane = laneFilter === "all" || ev.lane === laneFilter;
    return matchColor && matchType && matchLane;
  });

  const downloadCSV = () => {
    const headers = ["Event ID", "Tracker ID", "Vehicle Type", "Color", "Direction", "Lane", "Timestamp"];
    const rows = filteredEvents.map((ev) => [
      ev.id,
      `VEH-${ev.vehicle_id}`,
      ev.vehicle_type,
      ev.color,
      ev.direction,
      ev.lane || "Lane 2 (Center)",
      new Date(ev.detected_at).toLocaleString(),
    ]);
    const csvContent = [headers, ...rows].map((r) => r.join(",")).join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `vehicle_analytics_${Date.now()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const isLive = status === "LIVE STREAMING";

  return (
    <div style={{ minHeight: "100vh", background: "#0f172a", color: "#f8fafc", fontFamily: "system-ui, sans-serif", padding: "32px" }}>
      <div style={{ maxWidth: "1100px", margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "16px", marginBottom: "20px" }}>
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
              {uploading ? (uploadProgress < 100 ? `Uploading ${uploadProgress}%...` : "Analyzing...") : "Upload Traffic Video (.mp4)"}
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

        {stageText && (
          <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "10px", padding: "12px 16px", marginBottom: "24px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", fontWeight: 600, color: "#e2e8f0", marginBottom: "8px" }}>
              <span>{stageText}</span>
              <span>{uploadProgress}%</span>
            </div>
            <div style={{ width: "100%", height: "8px", background: "#0f172a", borderRadius: "999px", overflow: "hidden" }}>
              <div style={{
                width: `${uploadProgress}%`,
                height: "100%",
                background: uploadProgress === 100 && !uploading ? "#10b981" : "#38bdf8",
                transition: "width 0.2s ease"
              }} />
            </div>
          </div>
        )}

        {annotatedUrl && (
          <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "16px", marginBottom: "24px" }}>
            <div style={{ fontSize: "13px", fontWeight: 700, color: "#38bdf8", marginBottom: "10px" }}>
              ANNOTATED VISION OUTPUT (BOUNDING BOXES & LINE CROSSING)
            </div>
            <video src={annotatedUrl} controls autoPlay loop muted style={{ width: "100%", maxHeight: "420px", borderRadius: "8px", background: "#000" }} />
          </div>
        )}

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
          <div style={{ padding: "16px 20px", borderBottom: "1px solid #334155", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
            <div style={{ fontWeight: 700 }}>
              Recent Line-Crossing Detections ({filteredEvents.length})
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "6px", padding: "6px 10px", fontSize: "13px" }}
              >
                <option value="all">All Types</option>
                <option value="car">Car</option>
                <option value="bus">Bus</option>
                <option value="truck">Truck</option>
                <option value="motorcycle">Motorcycle</option>
              </select>

              <select
                value={colorFilter}
                onChange={(e) => setColorFilter(e.target.value)}
                style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "6px", padding: "6px 10px", fontSize: "13px" }}
              >
                <option value="all">All Colors</option>
                <option value="silver">Silver</option>
                <option value="blue">Blue</option>
                <option value="white">White</option>
                <option value="gray">Gray</option>
                <option value="red">Red</option>
                <option value="black">Black</option>
                <option value="yellow">Yellow</option>
              </select>

              <select
                value={laneFilter}
                onChange={(e) => setLaneFilter(e.target.value)}
                style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: "6px", padding: "6px 10px", fontSize: "13px" }}
              >
                <option value="all">All Lanes</option>
                <option value="Lane 1 (Left)">Lane 1 (Left)</option>
                <option value="Lane 2 (Center)">Lane 2 (Center)</option>
                <option value="Lane 3 (Right)">Lane 3 (Right)</option>
              </select>

              <button
                onClick={downloadCSV}
                style={{ background: "#10b981", color: "#0f172a", border: "none", borderRadius: "6px", padding: "6px 12px", fontSize: "13px", fontWeight: 700, cursor: "pointer" }}
              >
                Export CSV
              </button>
            </div>
          </div>

          <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
            <thead>
              <tr style={{ background: "#0f172a", color: "#94a3b8", fontSize: "12px" }}>
                <th style={{ padding: "12px 20px" }}>Event ID</th>
                <th style={{ padding: "12px 20px" }}>Tracker ID</th>
                <th style={{ padding: "12px 20px" }}>Type</th>
                <th style={{ padding: "12px 20px" }}>Color</th>
                <th style={{ padding: "12px 20px" }}>Direction</th>
                <th style={{ padding: "12px 20px" }}>Lane</th>
                <th style={{ padding: "12px 20px" }}>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {filteredEvents.map((ev) => (
                <tr key={ev.id} style={{ borderTop: "1px solid #334155", fontSize: "14px" }}>
                  <td style={{ padding: "12px 20px", color: "#94a3b8" }}>#{ev.id}</td>
                  <td style={{ padding: "12px 20px", fontWeight: 700, color: "#38bdf8" }}>VEH-{ev.vehicle_id}</td>
                  <td style={{ padding: "12px 20px", textTransform: "capitalize" }}>{ev.vehicle_type}</td>
                  <td style={{ padding: "12px 20px", textTransform: "capitalize" }}>{ev.color}</td>
                  <td style={{ padding: "12px 20px" }}>{ev.direction}</td>
                  <td style={{ padding: "12px 20px", color: "#a5b4fc", fontWeight: 600 }}>{ev.lane || "Lane 2 (Center)"}</td>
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
