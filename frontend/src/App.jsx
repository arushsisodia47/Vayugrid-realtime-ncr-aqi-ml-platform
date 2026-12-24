import { useEffect, useState } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:5000/api";

const STATION_OPTIONS = [
  { value: "all_faridabad", label: "All Faridabad" },
  { value: "10908", label: "Faridabad · Sector 11" },
  { value: "10820", label: "Faridabad · Sector 30" },
  { value: "10920", label: "Faridabad · NIT" },
  { value: "all_delhi", label: "All Delhi" },
  { value: "17", label: "Delhi · R K Puram" },
  { value: "8235", label: "Delhi · Jahangirpuri" },
  { value: "all_ncr", label: "All NCR (5 stations)" },
];

const POLLUTANTS = [
  { value: "pm25", label: "PM2.5", unit: "µg/m³" },
  { value: "pm10", label: "PM10", unit: "µg/m³" },
  { value: "no2", label: "NO₂", unit: "µg/m³" },
  { value: "so2", label: "SO₂", unit: "µg/m³" },
  { value: "co", label: "CO", unit: "mg/m³" },
];

const SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "trends", label: "Trends" },
  { id: "stations", label: "Stations" },
  { id: "forecast", label: "Forecast" },
  { id: "data-quality", label: "Data quality" },
];

function VayuGridLogo() {
  return (
    <div style={{ width: 34, height: 34, borderRadius: 9, background: "#0f766e", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round">
        <path d="M4 8h11a2.5 2.5 0 1 0-2.5-2.5" />
        <path d="M4 13h14a2.5 2.5 0 1 1-2.5 2.5" />
        <path d="M4 18h8" />
      </svg>
    </div>
  );
}

export default function App() {
  const [darkMode, setDarkMode] = useState(true);
  const [activeNav, setActiveNav] = useState("overview");
  const [station, setStation] = useState("all_faridabad");
  const [pollutant, setPollutant] = useState("pm25");
  const [days, setDays] = useState(30);
  const [nowIst, setNowIst] = useState(new Date());

  const [overview, setOverview] = useState(null);
  const [stations, setStations] = useState([]);
  const [timeseries, setTimeseries] = useState([]);
  const [trends, setTrends] = useState([]);
  const [events, setEvents] = useState(null);
  const [forecast, setForecast] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setInterval(() => setNowIst(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const formattedClock = nowIst.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  const t = darkMode
    ? {
        bg: "#111315",
        surface: "#1a1d21",
        track: "#262b31",
        border: "#2a2f35",
        text: "#f1f3f5",
        muted: "#9ca3af",
        grid: "#262b31",
        accent: "#14b8a6",
        tipBg: "#1a1d21",
        shadow: "0 1px 2px rgba(0,0,0,0.3)",
      }
    : {
        bg: "#f7f8f9",
        surface: "#ffffff",
        track: "#eef0f2",
        border: "#e5e7eb",
        text: "#111827",
        muted: "#6b7280",
        grid: "#eef0f2",
        accent: "#0f766e",
        tipBg: "#ffffff",
        shadow: "0 1px 2px rgba(17,24,39,0.04)",
      };

  useEffect(() => {
    setLoading(true);
    setError("");
    Promise.all([
      fetch(`${API_BASE}/overview?station=${station}&pollutant=${pollutant}`).then((r) => {
        if (!r.ok) throw new Error("overview failed");
        return r.json();
      }),
      fetch(`${API_BASE}/stations`).then((r) => r.json()),
      fetch(`${API_BASE}/timeseries?station=${station}&pollutant=${pollutant}&days=${days}`).then((r) => r.json()),
      fetch(`${API_BASE}/trends`).then((r) => r.json()),
      fetch(`${API_BASE}/events?station=${station}`).then((r) => r.json()),
      fetch(`${API_BASE}/forecast`).then((r) => r.json()),
    ])
      .then(([ov, st, ts, tr, ev, fc]) => {
        setOverview(ov);
        setStations(
          Array.isArray(st)
            ? st.map((s) => ({
                ...s,
                seven_day_avg_pm25:
                  s.seven_day_avg_pm25 !== null && !Number.isNaN(Number(s.seven_day_avg_pm25))
                    ? Number(s.seven_day_avg_pm25)
                    : 0,
              }))
            : []
        );
        setTimeseries(
          Array.isArray(ts)
            ? ts.map((d) => ({
                ...d,
                value: d.value !== null && !Number.isNaN(Number(d.value)) ? Number(d.value) : null,
                label: new Date(d.ts).toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
              }))
            : []
        );
        setTrends(
          Array.isArray(tr)
            ? tr.map((r) => ({
                month: r.month_label,
                faridabad: r.faridabad !== null && r.faridabad !== "NaN" ? Number(r.faridabad) : null,
                delhi: r.delhi !== null && r.delhi !== "NaN" ? Number(r.delhi) : null,
              }))
            : []
        );
        setEvents(ev);
        setForecast(fc);
      })
      .catch(() => {
        setError("Could not reach the API. Make sure the backend service is running.");
      })
      .finally(() => setLoading(false));
  }, [station, pollutant, days]);

  const scrollToSection = (id) => {
    setActiveNav(id);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const activePollutant = POLLUTANTS.find((p) => p.value === pollutant) || POLLUTANTS[0];

  const latestPoint = timeseries.length ? timeseries[timeseries.length - 1] : null;
  const latestValue =
    latestPoint?.value !== null && latestPoint?.value !== undefined
      ? Number(latestPoint.value).toFixed(1)
      : "--";
  const latestTimeLabel = latestPoint?.ts
    ? new Date(latestPoint.ts).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      }) + " IST"
    : "--";

  const grap = overview?.grap || {};
  const pct = overview?.pct_change_24h ?? 0;
  const metrics = forecast?.metrics;
  const rmseGain =
    metrics?.baseline?.rmse && metrics?.model?.rmse
      ? Math.round(((metrics.baseline.rmse - metrics.model.rmse) / metrics.baseline.rmse) * 1000) / 10
      : 0;

  const card = {
    background: t.surface,
    border: `1px solid ${t.border}`,
    borderRadius: 12,
    padding: "20px 22px",
    boxShadow: t.shadow,
  };

  const selectStyle = {
    background: t.surface,
    color: t.text,
    border: `1px solid ${t.border}`,
    borderRadius: 8,
    padding: "8px 12px",
    fontSize: 13.5,
    fontWeight: 500,
    cursor: "pointer",
    outline: "none",
  };

  const sectionLabel = {
    fontSize: 11.5,
    fontWeight: 600,
    letterSpacing: "0.05em",
    color: t.muted,
    marginBottom: 4,
    textTransform: "uppercase",
  };

  const badgeBg = darkMode ? `${grap.color || "#6b7280"}28` : `${grap.color || "#6b7280"}18`;

  const renderEventRow = (label, value, maxVal, barColor) => {
    const widthPct = maxVal > 0 ? Math.min(100, Math.round((value / maxVal) * 100)) : 0;
    return (
      <div style={{ display: "grid", gridTemplateColumns: "110px 1fr 44px", alignItems: "center", gap: 12, marginTop: 8 }}>
        <span style={{ fontSize: 13, color: t.muted }}>{label}</span>
        <div style={{ height: 10, borderRadius: 999, background: t.track, overflow: "hidden" }}>
          <div style={{ width: `${widthPct}%`, height: "100%", borderRadius: 999, background: barColor }} />
        </div>
        <span style={{ fontSize: 13, fontWeight: 600, textAlign: "right", color: t.text }}>{value || "--"}</span>
      </div>
    );
  };

  const diwaliMax = Math.max(events?.diwali?.week_before || 1, events?.diwali?.diwali_week || 1);
  const stubbleMax = Math.max(events?.stubble?.annual_mean || 1, events?.stubble?.stubble_season || 1);

  return (
    <div style={{ background: t.bg, color: t.text, minHeight: "100vh", width: "100%", transition: "background 0.2s ease, color 0.2s ease" }}>
      {/* Sticky Navbar */}
      <header style={{ background: t.surface, borderBottom: `1px solid ${t.border}`, position: "sticky", top: 0, zIndex: 20 }}>
        <div style={{ maxWidth: 1180, margin: "0 auto", padding: "0 24px", display: "flex", alignItems: "center", justifyContent: "space-between", height: 66, gap: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <VayuGridLogo />
            <div>
              <div style={{ fontWeight: 700, fontSize: 15.5, lineHeight: 1.15, letterSpacing: "-0.01em" }}>VayuGrid</div>
              <div style={{ fontSize: 11.5, color: t.muted }}>Delhi-NCR · 5 CPCB Stations</div>
              <div style={{ fontSize: 11, color: t.accent, fontWeight: 600, marginTop: 1, fontVariantNumeric: "tabular-nums" }}>
                {formattedClock} IST
              </div>
            </div>
          </div>

          <nav style={{ display: "flex", alignItems: "center", gap: 24, height: "100%" }}>
            {SECTIONS.map((s) => {
              const active = activeNav === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => scrollToSection(s.id)}
                  style={{
                    background: "none",
                    border: "none",
                    borderBottom: active ? `2px solid ${t.accent}` : "2px solid transparent",
                    color: active ? t.text : t.muted,
                    fontWeight: active ? 600 : 500,
                    fontSize: 14,
                    height: "100%",
                    cursor: "pointer",
                    padding: "0 2px",
                  }}
                >
                  {s.label}
                </button>
              );
            })}
          </nav>

          {/* Slider Dark/Light Mode Toggle */}
          <button
            onClick={() => setDarkMode((p) => !p)}
            aria-label="Toggle dark mode"
            style={{
              position: "relative",
              width: 48,
              height: 26,
              borderRadius: 999,
              border: `1px solid ${t.border}`,
              background: darkMode ? "#2a2f35" : "#e5e7eb",
              cursor: "pointer",
              padding: 0,
            }}
          >
            <span
              style={{
                position: "absolute",
                top: 2,
                left: darkMode ? 24 : 2,
                width: 20,
                height: 20,
                borderRadius: "50%",
                background: darkMode ? "#0f766e" : "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 11,
                transition: "left 0.2s ease",
                boxShadow: "0 1px 2px rgba(0,0,0,0.18)",
              }}
            >
              {darkMode ? "🌙" : "☀️"}
            </span>
          </button>
        </div>
      </header>

      <main style={{ maxWidth: 1180, margin: "0 auto", padding: "32px 24px 72px", display: "flex", flexDirection: "column", gap: 36 }}>
        {/* SECTION 1: OVERVIEW */}
        <section id="overview" style={{ scrollMarginTop: 84 }}>
          <div style={{ marginBottom: 16 }}>
            <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: "-0.02em" }}>
              Air quality overview
            </h1>
            <p style={{ margin: "6px 0 0", fontSize: 14, color: t.muted, maxWidth: 680 }}>
              Hourly readings from CPCB & HSPCB monitoring stations, cleaned in Python and stored in PostgreSQL.
            </p>
          </div>

          {overview?.current?.last_updated && (
            <div style={{ fontSize: 12.5, color: t.muted, marginBottom: 14 }}>
              Latest reading synced:{" "}
              <strong style={{ color: t.text }}>
                {new Date(overview.current.last_updated).toLocaleString("en-IN", {
                  timeZone: "Asia/Kolkata",
                  day: "2-digit",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                  hour12: true,
                })}{" "}
                IST
              </strong>
            </div>
          )}

          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBottom: 22 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 500, color: t.muted, marginBottom: 4 }}>Station</div>
              <select value={station} onChange={(e) => setStation(e.target.value)} style={selectStyle}>
                {STATION_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 500, color: t.muted, marginBottom: 4 }}>Pollutant</div>
              <select value={pollutant} onChange={(e) => setPollutant(e.target.value)} style={selectStyle}>
                {POLLUTANTS.map((p) => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </select>
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 500, color: t.muted, marginBottom: 4 }}>Range</div>
              <select value={days} onChange={(e) => setDays(Number(e.target.value))} style={selectStyle}>
                <option value={7}>Last 7 days</option>
                <option value={14}>Last 14 days</option>
                <option value={30}>Last 30 days</option>
                <option value={90}>Last 90 days</option>
                <option value={365}>Last 12 months</option>
              </select>
            </div>
          </div>

          {error && (
            <div style={{ ...card, borderColor: "#ef4444", color: "#ef4444", marginBottom: 20, fontSize: 14 }}>
              {error}
            </div>
          )}

          {loading && !overview ? (
            <p style={{ color: t.muted, fontSize: 14 }}>Loading readings...</p>
          ) : (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16, marginBottom: 16 }}>
                <div style={card}>
                  <div style={{ fontSize: 11.5, fontWeight: 600, letterSpacing: "0.04em", color: t.muted }}>
                    LATEST {activePollutant.label} (HOURLY)
                  </div>
                  <div style={{ fontSize: 34, fontWeight: 700, marginTop: 6 }}>
                    {latestValue}{" "}
                    <span style={{ fontSize: 15, fontWeight: 400, color: t.muted }}>{activePollutant.unit}</span>
                  </div>
                  <div style={{ fontSize: 12.5, marginTop: 8, color: t.accent, fontWeight: 500 }}>
                    Synced: {latestTimeLabel}
                  </div>
                </div>

                <div style={card}>
                  <div style={{ fontSize: 11.5, fontWeight: 600, letterSpacing: "0.04em", color: t.muted }}>LIVE AQI (CPCB)</div>
                  <div style={{ fontSize: 34, fontWeight: 700, marginTop: 6 }}>{overview?.aqi ?? "--"}</div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, fontSize: 13 }}>
                    <span
                      style={{
                        padding: "2px 10px",
                        borderRadius: 999,
                        fontWeight: 600,
                        fontSize: 12,
                        background: badgeBg,
                        color: grap.color || t.text,
                      }}
                    >
                      ● {grap.category || "N/A"}
                    </span>
                    <span style={{ color: t.muted }}>
                      {overview?.prominent_pollutant ? `Lead: ${overview.prominent_pollutant}` : ""}
                    </span>
                  </div>
                </div>

                <div style={card}>
                  <div style={{ fontSize: 11.5, fontWeight: 600, letterSpacing: "0.04em", color: t.muted }}>
                    24H AVERAGE {activePollutant.label}
                  </div>
                  <div style={{ fontSize: 34, fontWeight: 700, marginTop: 6 }}>
                    {overview?.current?.selected_avg ?? "--"}{" "}
                    <span style={{ fontSize: 15, fontWeight: 400, color: t.muted }}>{activePollutant.unit}</span>
                  </div>
                  <div style={{ fontSize: 13, marginTop: 8, color: t.muted }}>
                    {Math.abs(pct)}% {pct >= 0 ? "higher" : "lower"} than the previous 24 hours
                  </div>
                </div>

                <div style={card}>
                  <div style={{ fontSize: 11.5, fontWeight: 600, letterSpacing: "0.04em", color: t.muted }}>POOR OR WORSE DAYS</div>
                  <div style={{ fontSize: 34, fontWeight: 700, marginTop: 6 }}>
                    {overview?.poor_days?.poor_or_worse_days ?? 0}{" "}
                    <span style={{ fontSize: 15, fontWeight: 400, color: t.muted }}>of {overview?.poor_days?.total_days ?? 365}</span>
                  </div>
                  <div style={{ fontSize: 13, marginTop: 8, color: t.muted }}>
                    Last 12 months, daily mean PM2.5 above 90 µg/m³
                  </div>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16, marginBottom: 18 }}>
                <div style={card}>
                  <div style={{ fontSize: 11.5, fontWeight: 600, letterSpacing: "0.04em", color: t.muted }}>NEXT 24H PEAK (FORECAST)</div>
                  <div style={{ fontSize: 34, fontWeight: 700, marginTop: 6 }}>
                    {forecast?.projected_peak_24h ?? "--"}{" "}
                    <span style={{ fontSize: 15, fontWeight: 400, color: t.muted }}>µg/m³</span>
                  </div>
                  <div style={{ fontSize: 13, marginTop: 8, color: t.muted }}>
                    GRAP {grap.stage || "None"} · {grap.action || "Normal activity"}
                  </div>
                </div>

                <div style={card}>
                  <div style={{ fontSize: 11.5, fontWeight: 600, letterSpacing: "0.04em", color: t.muted }}>DATA COMPLETENESS</div>
                  <div style={{ fontSize: 34, fontWeight: 700, marginTop: 6 }}>{overview?.completeness_30d ?? 0}%</div>
                  <div style={{ fontSize: 13, marginTop: 8, color: t.muted }}>
                    Last 30 days across selected monitor(s)
                  </div>
                </div>
              </div>

              <div style={card}>
                <div style={sectionLabel}>Concentration trend</div>
                <h2 style={{ margin: "0 0 16px", fontSize: 17, fontWeight: 600 }}>
                  {activePollutant.label}: last {days} days
                </h2>
                <div style={{ width: "100%", height: 300 }}>
                  <ResponsiveContainer>
                    <AreaChart data={timeseries}>
                      <defs>
                        <linearGradient id="cleanFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#0f766e" stopOpacity={0.22} />
                          <stop offset="95%" stopColor="#0f766e" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke={t.grid} />
                      <XAxis dataKey="label" minTickGap={32} fontSize={12} stroke={t.muted} />
                      <YAxis fontSize={12} stroke={t.muted} />
                      <Tooltip contentStyle={{ background: t.tipBg, border: `1px solid ${t.border}`, borderRadius: 8, color: t.text }} />
                      <Area type="monotone" dataKey="value" name={`${activePollutant.label} (${activePollutant.unit})`} stroke="#0f766e" strokeWidth={2} fill="url(#cleanFill)" connectNulls isAnimationActive={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </>
          )}
        </section>

        {/* SECTION 2: MONTHLY TRENDS + EVENTS */}
        <section id="trends" style={{ scrollMarginTop: 84, display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={card}>
            <div style={sectionLabel}>Trends</div>
            <h2 style={{ margin: "0 0 16px", fontSize: 19, fontWeight: 600 }}>Monthly Mean PM2.5 — Faridabad vs. Delhi</h2>
            <div style={{ width: "100%", height: 320 }}>
              <ResponsiveContainer>
                <LineChart data={trends}>
                  <CartesianGrid strokeDasharray="3 3" stroke={t.grid} />
                  <XAxis dataKey="month" stroke={t.muted} fontSize={12} />
                  <YAxis stroke={t.muted} fontSize={12} />
                  <Tooltip contentStyle={{ background: t.tipBg, border: `1px solid ${t.border}`, borderRadius: 8, color: t.text }} />
                  <Line type="monotone" dataKey="faridabad" name="Faridabad (µg/m³)" stroke="#0f766e" strokeWidth={2.5} dot={{ r: 3 }} connectNulls isAnimationActive={false} />
                  <Line type="monotone" dataKey="delhi" name="Delhi (µg/m³)" stroke="#d97706" strokeWidth={2.5} dot={{ r: 3 }} connectNulls isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {events && (
            <div style={card}>
              <div style={sectionLabel}>Events</div>
              <h2 style={{ margin: "0 0 4px", fontSize: 19, fontWeight: 600 }}>Diwali and stubble-burning effect</h2>
              <p style={{ margin: "0 0 20px", fontSize: 13.5, color: t.muted }}>
                Observed mean PM2.5 (µg/m³) compared with a normal period across selected monitor(s).
              </p>

              <div style={{ marginBottom: 22 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontWeight: 600, fontSize: 14.5 }}>Diwali week</span>
                  <span style={{ fontWeight: 700, fontSize: 14.5, color: events.diwali.pct_change >= 0 ? "#ef4444" : "#10b981" }}>
                    {events.diwali.pct_change >= 0 ? `+${events.diwali.pct_change}%` : `${events.diwali.pct_change}%`}
                  </span>
                </div>
                {renderEventRow("Week before", events.diwali.week_before, diwaliMax, "#64748b")}
                {renderEventRow("Diwali week", events.diwali.diwali_week, diwaliMax, "#dc2626")}
              </div>

              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontWeight: 600, fontSize: 14.5 }}>Stubble-burning season (20 Oct–15 Nov)</span>
                  <span style={{ fontWeight: 700, fontSize: 14.5, color: events.stubble.pct_change >= 0 ? "#ef4444" : "#10b981" }}>
                    {events.stubble.pct_change >= 0 ? `+${events.stubble.pct_change}%` : `${events.stubble.pct_change}%`}
                  </span>
                </div>
                {renderEventRow("Annual mean", events.stubble.annual_mean, stubbleMax, "#64748b")}
                {renderEventRow("Season mean", events.stubble.stubble_season, stubbleMax, "#ea580c")}
              </div>
            </div>
          )}
        </section>

        {/* SECTION 3: STATIONS */}
        <section id="stations" style={{ scrollMarginTop: 84 }}>
          <div style={card}>
            <div style={sectionLabel}>Stations</div>
            <h2 style={{ margin: "0 0 16px", fontSize: 19, fontWeight: 600 }}>7-Day Mean PM2.5 by Station</h2>
            <div style={{ width: "100%", height: 320 }}>
              <ResponsiveContainer>
                <BarChart data={stations} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke={t.grid} horizontal={false} />
                  <XAxis type="number" stroke={t.muted} fontSize={12} />
                  <YAxis type="category" dataKey="station_name" width={170} stroke={t.muted} fontSize={12} />
                  <Tooltip contentStyle={{ background: t.tipBg, border: `1px solid ${t.border}`, borderRadius: 8, color: t.text }} />
                  <Bar dataKey="seven_day_avg_pm25" name="7-Day Avg PM2.5 (µg/m³)" fill="#0f766e" radius={[0, 4, 4, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        {/* SECTION 4: FORECAST + MODEL CHECK */}
        <section id="forecast" style={{ scrollMarginTop: 84, display: "flex", flexDirection: "column", gap: 20 }}>
          {metrics && (
            <div style={card}>
              <div style={sectionLabel}>Model check</div>
              <h2 style={{ margin: "0 0 4px", fontSize: 19, fontWeight: 600 }}>Forecast vs baseline</h2>
              <p style={{ margin: "0 0 18px", fontSize: 13.5, color: t.muted }}>
                24-hour horizon, chronological 80/20 holdout on Faridabad hourly PM2.5.
              </p>

              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14, marginBottom: 16 }}>
                <thead>
                  <tr style={{ textAlign: "left", borderBottom: `1px solid ${t.border}`, color: t.muted }}>
                    <th style={{ padding: "8px 4px", fontWeight: 500 }}>Model</th>
                    <th style={{ padding: "8px 4px", fontWeight: 500 }}>MAE</th>
                    <th style={{ padding: "8px 4px", fontWeight: 500 }}>RMSE</th>
                  </tr>
                </thead>
                <tbody>
                  <tr style={{ borderBottom: `1px solid ${t.border}` }}>
                    <td style={{ padding: "12px 4px", color: t.muted }}>Persistence baseline (t−24h)</td>
                    <td style={{ padding: "12px 4px" }}>{metrics.baseline.mae}</td>
                    <td style={{ padding: "12px 4px" }}>{metrics.baseline.rmse}</td>
                  </tr>
                  <tr>
                    <td style={{ padding: "12px 4px", fontWeight: 700 }}>{metrics.model.name}</td>
                    <td style={{ padding: "12px 4px", fontWeight: 700 }}>{metrics.model.mae}</td>
                    <td style={{ padding: "12px 4px", fontWeight: 700 }}>{metrics.model.rmse}</td>
                  </tr>
                </tbody>
              </table>

              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                <span style={{ padding: "4px 12px", borderRadius: 999, fontSize: 12.5, fontWeight: 600, background: "rgba(15,118,110,0.16)", color: "#14b8a6" }}>
                  ● {metrics.mae_improvement_pct}% lower MAE
                </span>
                <span style={{ fontSize: 13, color: t.muted }}>
                  and {rmseGain}% lower RMSE than baseline (errors in µg/m³).
                </span>
              </div>
              <p style={{ margin: "12px 0 0", fontSize: 12.5, color: t.muted }}>
                Honest benchmark: predicting the delta from yesterday cuts extreme winter spike errors without external wind/humidity data.
              </p>
            </div>
          )}

          <div style={card}>
            <div style={sectionLabel}>Recent actuals</div>
            <h2 style={{ margin: "0 0 14px", fontSize: 18, fontWeight: 600 }}>Last 48 Hours — Faridabad Hourly PM2.5</h2>
            <div style={{ width: "100%", height: 280 }}>
              <ResponsiveContainer>
                <AreaChart data={(forecast?.recent_actuals || []).map((r) => ({ ...r, actual: r.actual !== null ? Number(r.actual) : null, label: new Date(r.ts).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke={t.grid} />
                  <XAxis dataKey="label" stroke={t.muted} fontSize={11} minTickGap={25} />
                  <YAxis stroke={t.muted} fontSize={12} />
                  <Tooltip contentStyle={{ background: t.tipBg, border: `1px solid ${t.border}`, borderRadius: 8, color: t.text }} />
                  <Area type="monotone" dataKey="actual" name="Actual PM2.5 (µg/m³)" stroke="#0f766e" fill="#0f766e" fillOpacity={0.14} connectNulls isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        {/* SECTION 5: DATA QUALITY */}
        <section id="data-quality" style={{ scrollMarginTop: 84 }}>
          <div style={card}>
            <div style={sectionLabel}>Data quality</div>
            <h2 style={{ margin: "0 0 14px", fontSize: 19, fontWeight: 600 }}>12-Month Station Data Completeness</h2>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                <thead>
                  <tr style={{ textAlign: "left", borderBottom: `1px solid ${t.border}`, color: t.muted }}>
                    <th style={{ padding: "10px 8px" }}>Station</th>
                    <th style={{ padding: "10px 8px" }}>City</th>
                    <th style={{ padding: "10px 8px" }}>Hourly Rows</th>
                    <th style={{ padding: "10px 8px" }}>PM2.5 %</th>
                    <th style={{ padding: "10px 8px" }}>PM10 %</th>
                  </tr>
                </thead>
                <tbody>
                  {stations.map((s) => (
                    <tr key={s.station_id} style={{ borderBottom: `1px solid ${t.border}` }}>
                      <td style={{ padding: "12px 8px", fontWeight: 500 }}>{s.station_name}</td>
                      <td style={{ padding: "12px 8px", color: t.muted }}>{s.city}</td>
                      <td style={{ padding: "12px 8px" }}>{Number(s.total_rows).toLocaleString()}</td>
                      <td style={{ padding: "12px 8px", fontWeight: 600 }}>{s.pm25_completeness_pct}%</td>
                      <td style={{ padding: "12px 8px", fontWeight: 600 }}>{s.pm10_completeness_pct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}