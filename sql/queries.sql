-- 1. Overall station summary (PM2.5, PM10, NO2, SO2, CO)
SELECT s.station_name, s.city,
       ROUND(AVG(r.pm25), 1) AS avg_pm25,
       ROUND(AVG(r.pm10), 1) AS avg_pm10,
       ROUND(AVG(r.no2), 1)  AS avg_no2,
       ROUND(AVG(r.so2), 1)  AS avg_so2,
       ROUND(AVG(r.co), 2)   AS avg_co,
       COUNT(*)              AS total_hours
FROM readings r
JOIN stations s ON s.station_id = r.station_id
GROUP BY s.station_name, s.city
ORDER BY avg_pm25 DESC;

-- 2. Faridabad vs Delhi head-to-head comparison
SELECT s.city,
       ROUND(AVG(r.pm25), 1) AS avg_pm25,
       ROUND(MAX(r.pm25), 1) AS peak_pm25,
       ROUND(AVG(r.pm10), 1) AS avg_pm10
FROM readings r
JOIN stations s ON s.station_id = r.station_id
GROUP BY s.city;

-- 3. Seven-day mean PM2.5 by station (for dashboard comparison bars)
SELECT s.station_name, s.city,
       ROUND(AVG(r.pm25), 1) AS seven_day_avg_pm25
FROM readings r
JOIN stations s ON s.station_id = r.station_id
WHERE r.timestamp_ist >= (SELECT MAX(timestamp_ist) - INTERVAL '7 days' FROM readings)
GROUP BY s.station_name, s.city
ORDER BY seven_day_avg_pm25 DESC;

-- 4. Rolling 24-hour average PM2.5 (window function)
SELECT station_id, timestamp_ist, pm25,
       ROUND(AVG(pm25) OVER (
           PARTITION BY station_id
           ORDER BY timestamp_ist
           ROWS BETWEEN 23 PRECEDING AND CURRENT ROW
       ), 1) AS rolling_24h_pm25
FROM readings
WHERE pm25 IS NOT NULL
ORDER BY timestamp_ist DESC
LIMIT 100;

-- 5. Hour-by-month PM2.5 heatmap (Faridabad)
SELECT EXTRACT(MONTH FROM r.timestamp_ist)::INT AS month,
       EXTRACT(HOUR FROM r.timestamp_ist)::INT  AS hour_ist,
       ROUND(AVG(r.pm25), 1)                    AS avg_pm25
FROM readings r
JOIN stations s ON s.station_id = r.station_id
WHERE s.city = 'Faridabad' AND r.pm25 IS NOT NULL
GROUP BY 1, 2
ORDER BY 1, 2;

-- 6. Weekday vs Weekend PM2.5 comparison
SELECT s.city,
       CASE WHEN EXTRACT(ISODOW FROM r.timestamp_ist) IN (6, 7) THEN 'Weekend' ELSE 'Weekday' END AS day_type,
       ROUND(AVG(r.pm25), 1) AS avg_pm25
FROM readings r
JOIN stations s ON s.station_id = r.station_id
WHERE r.pm25 IS NOT NULL
GROUP BY s.city, day_type
ORDER BY s.city, day_type;

-- 7. Days exceeding CPCB "Poor" PM2.5 threshold (> 90 µg/m³ daily mean)
WITH daily AS (
    SELECT s.city, DATE(r.timestamp_ist) AS dt, AVG(r.pm25) AS daily_pm25
    FROM readings r
    JOIN stations s ON s.station_id = r.station_id
    WHERE r.pm25 IS NOT NULL
    GROUP BY s.city, DATE(r.timestamp_ist)
)
SELECT city,
       COUNT(*) FILTER (WHERE daily_pm25 > 90)  AS poor_or_worse_days,
       COUNT(*) FILTER (WHERE daily_pm25 > 120) AS very_poor_or_worse_days,
       COUNT(*)                                 AS total_days
FROM daily
GROUP BY city;

-- 8. Diwali week impact vs previous week (adjust dates to your dataset year)
SELECT CASE
           WHEN DATE(timestamp_ist) BETWEEN '2026-11-05' AND '2026-11-11' THEN 'Diwali Week'
           WHEN DATE(timestamp_ist) BETWEEN '2026-10-29' AND '2026-11-04' THEN 'Week Before'
       END AS period,
       ROUND(AVG(pm25), 1) AS avg_pm25
FROM readings
WHERE DATE(timestamp_ist) BETWEEN '2026-10-29' AND '2026-11-11'
  AND pm25 IS NOT NULL
GROUP BY period;

-- 9. Stubble-burning season (20 Oct - 15 Nov) vs rest of year
SELECT CASE
           WHEN (EXTRACT(MONTH FROM timestamp_ist) = 10 AND EXTRACT(DAY FROM timestamp_ist) >= 20)
             OR (EXTRACT(MONTH FROM timestamp_ist) = 11 AND EXTRACT(DAY FROM timestamp_ist) <= 15)
           THEN 'Stubble Season (20 Oct-15 Nov)'
           ELSE 'Rest of Year'
       END AS season_flag,
       ROUND(AVG(pm25), 1) AS avg_pm25
FROM readings
WHERE pm25 IS NOT NULL
GROUP BY season_flag;

-- 10. Monthly trend across cities
SELECT DATE_TRUNC('month', r.timestamp_ist)::DATE AS month,
       s.city,
       ROUND(AVG(r.pm25), 1) AS avg_pm25
FROM readings r
JOIN stations s ON s.station_id = r.station_id
WHERE r.pm25 IS NOT NULL
GROUP BY 1, 2
ORDER BY 1, 2;

-- 11. Worst 10 hours on record (peak pollution events)
SELECT s.station_name, r.timestamp_ist, r.pm25, r.pm10
FROM readings r
JOIN stations s ON s.station_id = r.station_id
WHERE r.pm25 IS NOT NULL
ORDER BY r.pm25 DESC
LIMIT 10;

-- 12. Data completeness (% of non-null PM2.5 per station)
SELECT s.station_name, s.city,
       COUNT(*) AS total_rows,
       ROUND(100.0 * COUNT(r.pm25) / NULLIF(COUNT(*), 0), 1) AS pm25_completeness_pct
FROM readings r
JOIN stations s ON s.station_id = r.station_id
GROUP BY s.station_name, s.city
ORDER BY pm25_completeness_pct DESC;