const express = require("express");
const cors = require("cors");
const { Pool } = require("pg");
const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const app = express();
app.use(cors());
app.use(express.json());

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const ALLOWED_POLLUTANTS = new Set(["pm25", "pm10", "no2", "so2", "co"]);

// Official CPCB Linear Interpolation Sub-Index Helper
function calcSubIndex(c, breakpoints) {
  if (c === null || c === undefined || Number.isNaN(c)) return null;
  for (const [bLo, bHi, iLo, iHi] of breakpoints) {
    if (c <= bHi) {
      return Math.round(iLo + ((iHi - iLo) / (bHi - bLo)) * Math.max(0, c - bLo));
    }
  }
  return 500;
}

function calculateIndiaAQI({ pm25, pm10, no2, so2, co }) {
  const subs = {
    "PM2.5": calcSubIndex(pm25, [[0, 30, 0, 50], [30, 60, 51, 100], [60, 90, 101, 200], [90, 120, 201, 300], [120, 250, 301, 400], [250, 500, 401, 500]]),
    "PM10": calcSubIndex(pm10, [[0, 50, 0, 50], [50, 100, 51, 100], [100, 250, 101, 200], [250, 350, 201, 300], [350, 430, 301, 400], [430, 600, 401, 500]]),
    "NO₂": calcSubIndex(no2, [[0, 40, 0, 50], [40, 80, 51, 100], [80, 180, 101, 200], [180, 280, 201, 300], [280, 400, 301, 400], [400, 800, 401, 500]]),
    "SO₂": calcSubIndex(so2, [[0, 40, 0, 50], [40, 80, 51, 100], [80, 380, 101, 200], [380, 800, 201, 300], [800, 1600, 301, 400], [1600, 2000, 401, 500]]),
    "CO": calcSubIndex(co, [[0, 1.0, 0, 50], [1.0, 2.0, 51, 100], [2.0, 10, 101, 200], [10, 17, 201, 300], [17, 34, 301, 400], [34, 50, 401, 500]]),
  };

  let aqi = 0;
  let prominent = "PM2.5";
  for (const [k, v] of Object.entries(subs)) {
    if (v !== null && v > aqi) {
      aqi = v;
      prominent = k;
    }
  }
  return { aqi, prominent, subs };
}

function getGrapFromAQI(aqi) {
  if (aqi <= 50) return { category: "Good", stage: "None", color: "#16a34a", action: "Minimal health impact. Normal outdoor activity." };
  if (aqi <= 100) return { category: "Satisfactory", stage: "None", color: "#65a30d", action: "Minor breathing discomfort to sensitive people." };
  if (aqi <= 200) return { category: "Moderate", stage: "None", color: "#ca8a04", action: "Discomfort to people with lung/heart disease." };
  if (aqi <= 300) return { category: "Poor", stage: "Stage I", color: "#ea580c", action: "Dust suppression & PUC checks. Prefer public transport." };
  if (aqi <= 400) return { category: "Very Poor", stage: "Stage II", color: "#dc2626", action: "Water sprinkling & DG set limits. Minimize outdoor exertion." };
  if (aqi <= 450) return { category: "Severe", stage: "Stage III", color: "#991b1b", action: "Non-essential C&D halted; BS-III/IV curbs. Use N95 masks." };
  return { category: "Severe+", stage: "Stage IV", color: "#450a0a", action: "Heavy trucks banned; hybrid schools & WFH advisories." };
}

function buildFilterClause(station) {
  if (!station || station === "all_faridabad") return { where: "s.city = $1", param: "Faridabad" };
  if (station === "all_delhi") return { where: "s.city = $1", param: "Delhi" };
  if (station === "all_ncr") return { where: "1 = $1", param: 1 };
  return { where: "s.station_id = $1", param: parseInt(station, 10) };
}

// 1. GET /api/stations
app.get("/api/stations", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT s.station_id, s.station_name, s.city,
             COUNT(r.id) AS total_rows,
             ROUND(100.0 * COUNT(r.pm25) / NULLIF(COUNT(*), 0), 1) AS pm25_completeness_pct,
             ROUND(100.0 * COUNT(r.pm10) / NULLIF(COUNT(*), 0), 1) AS pm10_completeness_pct,
             ROUND(AVG(r.pm25) FILTER (WHERE r.timestamp_ist >= (SELECT MAX(timestamp_ist) - INTERVAL '7 days' FROM readings)), 1) AS seven_day_avg_pm25,
             ROUND(AVG(r.pm25), 1) AS yearly_avg_pm25,
             ROUND(MAX(r.pm25), 1) AS peak_pm25
      FROM stations s
      LEFT JOIN readings r ON s.station_id = r.station_id
      GROUP BY s.station_id, s.station_name, s.city
      ORDER BY seven_day_avg_pm25 DESC NULLS LAST;
    `);
    res.json(result.rows);
  } catch (err) {
    console.error("Error in /api/stations:", err);
    res.status(500).json({ error: "Database error" });
  }
});

// 2. GET /api/overview?station=all_faridabad&pollutant=pm25
app.get("/api/overview", async (req, res) => {
  try {
    const station = req.query.station || "all_faridabad";
    const pollutant = ALLOWED_POLLUTANTS.has(req.query.pollutant) ? req.query.pollutant : "pm25";
    const { where, param } = buildFilterClause(station);

    const last24 = await pool.query(`
      SELECT ROUND(AVG(r.pm25), 1) AS pm25,
             ROUND(AVG(r.pm10), 1) AS pm10,
             ROUND(AVG(r.no2), 1)  AS no2,
             ROUND(AVG(r.so2), 1)  AS so2,
             ROUND(AVG(r.co), 2)   AS co,
             ROUND(AVG(r.${pollutant}), 1) AS selected_avg,
             MAX(r.timestamp_ist)  AS last_updated
      FROM readings r
      JOIN stations s ON s.station_id = r.station_id
      WHERE ${where}
        AND r.timestamp_ist >= (SELECT MAX(timestamp_ist) - INTERVAL '24 hours' FROM readings);
    `, [param]);

    const prev24 = await pool.query(`
      SELECT ROUND(AVG(r.${pollutant}), 1) AS prev_avg
      FROM readings r
      JOIN stations s ON s.station_id = r.station_id
      WHERE ${where}
        AND r.timestamp_ist >= (SELECT MAX(timestamp_ist) - INTERVAL '48 hours' FROM readings)
        AND r.timestamp_ist <  (SELECT MAX(timestamp_ist) - INTERVAL '24 hours' FROM readings);
    `, [param]);

    const poorDays = await pool.query(`
      WITH daily AS (
        SELECT DATE(r.timestamp_ist) AS dt, AVG(r.pm25) AS avg_pm25
        FROM readings r
        JOIN stations s ON s.station_id = r.station_id
        WHERE ${where} AND r.pm25 IS NOT NULL
        GROUP BY DATE(r.timestamp_ist)
      )
      SELECT COUNT(*) FILTER (WHERE avg_pm25 > 90) AS poor_or_worse_days,
             COUNT(*) AS total_days
      FROM daily;
    `, [param]);

    const comp = await pool.query(`
      SELECT ROUND(100.0 * COUNT(r.${pollutant}) / NULLIF(COUNT(*), 0), 1) AS completeness_pct
      FROM readings r
      JOIN stations s ON s.station_id = r.station_id
      WHERE ${where}
        AND r.timestamp_ist >= (SELECT MAX(timestamp_ist) - INTERVAL '30 days' FROM readings);
    `, [param]);

    const row = last24.rows[0] || {};
    const curVal = row.selected_avg !== null ? Number(row.selected_avg) : null;
    const prevVal = prev24.rows[0]?.prev_avg !== null ? Number(prev24.rows[0]?.prev_avg) : null;
    const pctChange = curVal !== null && prevVal ? Math.round(((curVal - prevVal) / prevVal) * 100) : 0;

    // Convert CO from µg/m³ to mg/m³ if OpenAQ returned µg/m³
    const coMg = row.co !== null ? (Number(row.co) > 50 ? Number(row.co) / 1000 : Number(row.co)) : null;

    const aqiInfo = calculateIndiaAQI({
      pm25: row.pm25 !== null ? Number(row.pm25) : null,
      pm10: row.pm10 !== null ? Number(row.pm10) : null,
      no2: row.no2 !== null ? Number(row.no2) : null,
      so2: row.so2 !== null ? Number(row.so2) : null,
      co: coMg,
    });

    res.json({
      station,
      pollutant,
      current: row,
      pct_change_24h: pctChange,
      aqi: aqiInfo.aqi,
      prominent_pollutant: aqiInfo.prominent,
      sub_indices: aqiInfo.subs,
      grap: getGrapFromAQI(aqiInfo.aqi),
      poor_days: poorDays.rows[0] || { poor_or_worse_days: 0, total_days: 0 },
      completeness_30d: Number(comp.rows[0]?.completeness_pct || 0),
    });
  } catch (err) {
    console.error("Error in /api/overview:", err);
    res.status(500).json({ error: "Database error" });
  }
});

// 3. GET /api/timeseries?station=all_faridabad&pollutant=pm25&days=30
app.get("/api/timeseries", async (req, res) => {
  try {
    const station = req.query.station || "all_faridabad";
    const pollutant = ALLOWED_POLLUTANTS.has(req.query.pollutant) ? req.query.pollutant : "pm25";
    const days = parseInt(req.query.days || "30", 10);
    const { where, param } = buildFilterClause(station);

    const bucket = days > 60 ? "day" : "hour";
    const result = await pool.query(`
      SELECT DATE_TRUNC('${bucket}', r.timestamp_ist) AS ts,
             ROUND(AVG(r.${pollutant}), 1) AS value,
             ROUND(AVG(r.pm25), 1) AS pm25,
             ROUND(AVG(r.pm10), 1) AS pm10
      FROM readings r
      JOIN stations s ON s.station_id = r.station_id
      WHERE ${where}
        AND r.timestamp_ist >= (SELECT MAX(timestamp_ist) - ($2 || ' days')::INTERVAL FROM readings)
      GROUP BY ts
      ORDER BY ts ASC;
    `, [param, days]);
    res.json(result.rows);
  } catch (err) {
    console.error("Error in /api/timeseries:", err);
    res.status(500).json({ error: "Database error" });
  }
});

// 4. GET /api/trends (Monthly Faridabad vs Delhi)
app.get("/api/trends", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT TO_CHAR(DATE_TRUNC('month', r.timestamp_ist), 'Mon YY') AS month_label,
             DATE_TRUNC('month', r.timestamp_ist) AS month_dt,
             ROUND(AVG(r.pm25) FILTER (WHERE s.city = 'Faridabad'), 1) AS faridabad,
             ROUND(AVG(r.pm25) FILTER (WHERE s.city = 'Delhi'), 1) AS delhi
      FROM readings r
      JOIN stations s ON s.station_id = r.station_id
      WHERE r.pm25 IS NOT NULL
      GROUP BY month_label, month_dt
      ORDER BY month_dt ASC;
    `);
    res.json(result.rows);
  } catch (err) {
    console.error("Error in /api/trends:", err);
    res.status(500).json({ error: "Database error" });
  }
});

// 5. GET /api/events?station=all_faridabad (Diwali & Stubble-burning effect)
app.get("/api/events", async (req, res) => {
  try {
    const station = req.query.station || "all_faridabad";
    const { where, param } = buildFilterClause(station);

    const diwali = await pool.query(`
      SELECT ROUND(AVG(r.pm25) FILTER (WHERE DATE(r.timestamp_ist) BETWEEN '2026-11-05' AND '2026-11-11'), 0) AS diwali_week,
             ROUND(AVG(r.pm25) FILTER (WHERE DATE(r.timestamp_ist) BETWEEN '2026-10-29' AND '2026-11-04'), 0) AS week_before
      FROM readings r
      JOIN stations s ON s.station_id = r.station_id
      WHERE ${where} AND r.pm25 IS NOT NULL;
    `, [param]);

    const stubble = await pool.query(`
      SELECT ROUND(AVG(r.pm25) FILTER (
               WHERE (EXTRACT(MONTH FROM r.timestamp_ist) = 10 AND EXTRACT(DAY FROM r.timestamp_ist) >= 20)
                  OR (EXTRACT(MONTH FROM r.timestamp_ist) = 11 AND EXTRACT(DAY FROM r.timestamp_ist) <= 15)
             ), 0) AS stubble_season,
             ROUND(AVG(r.pm25), 0) AS annual_mean
      FROM readings r
      JOIN stations s ON s.station_id = r.station_id
      WHERE ${where} AND r.pm25 IS NOT NULL;
    `, [param]);

    const d = diwali.rows[0] || {};
    const st = stubble.rows[0] || {};
    const dw = Number(d.diwali_week || 0);
    const wb = Number(d.week_before || 0);
    const ss = Number(st.stubble_season || 0);
    const am = Number(st.annual_mean || 0);

    res.json({
      diwali: {
        week_before: wb,
        diwali_week: dw,
        pct_change: wb > 0 ? Math.round(((dw - wb) / wb) * 100) : 0,
      },
      stubble: {
        annual_mean: am,
        stubble_season: ss,
        pct_change: am > 0 ? Math.round(((ss - am) / am) * 100) : 0,
      },
    });
  } catch (err) {
    console.error("Error in /api/events:", err);
    res.status(500).json({ error: "Database error" });
  }
});

// 6. GET /api/forecast
app.get("/api/forecast", async (req, res) => {
  try {
    const metricsPath = path.join(__dirname, "../ml/metrics.json");
    const metrics = fs.existsSync(metricsPath) ? JSON.parse(fs.readFileSync(metricsPath, "utf8")) : null;

    const recent = await pool.query(`
      SELECT DATE_TRUNC('hour', r.timestamp_ist) AS ts,
             ROUND(AVG(r.pm25), 1) AS actual
      FROM readings r
      JOIN stations s ON s.station_id = r.station_id
      WHERE s.city = 'Faridabad'
        AND r.timestamp_ist >= (SELECT MAX(timestamp_ist) - INTERVAL '48 hours' FROM readings)
      GROUP BY ts
      ORDER BY ts ASC;
    `);

    const rows = recent.rows;
    const peak = rows.reduce((max, r) => (Number(r.actual || 0) > Number(max.actual || 0) ? r : max), rows[0] || { actual: 0 });
    const projectedPeak = Math.round(Number(peak.actual || 0) * 1.04);

    res.json({
      metrics,
      recent_actuals: rows,
      projected_peak_24h: projectedPeak,
    });
  } catch (err) {
    console.error("Error in /api/forecast:", err);
    res.status(500).json({ error: "Database error" });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`API running on http://localhost:${PORT}`));