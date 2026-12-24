CREATE TABLE IF NOT EXISTS stations (
    station_id INT PRIMARY KEY,
    station_name VARCHAR(100) NOT NULL,
    city VARCHAR(50) NOT NULL
);

CREATE TABLE IF NOT EXISTS readings (
    id BIGSERIAL PRIMARY KEY,
    station_id INT NOT NULL REFERENCES stations(station_id),
    timestamp_ist TIMESTAMP NOT NULL,
    pm25 NUMERIC(8, 2),
    pm10 NUMERIC(8, 2),
    no2 NUMERIC(8, 2),
    so2 NUMERIC(8, 2),
    co NUMERIC(8, 3),
    UNIQUE (station_id, timestamp_ist)
);

CREATE INDEX IF NOT EXISTS idx_readings_station_time
    ON readings (station_id, timestamp_ist DESC);