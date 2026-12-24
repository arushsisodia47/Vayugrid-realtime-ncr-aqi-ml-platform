import os
from datetime import datetime, timezone, timedelta
import requests
import psycopg2
from dotenv import load_dotenv

load_dotenv()

API_KEY = os.getenv("OPENAQ_API_KEY")
DATABASE_URL = os.getenv("DATABASE_URL")
IST = timezone(timedelta(hours=5, minutes=30))

# Matches the 5 stations present in Neon's `stations` table
STATIONS = [10908, 10820, 10920, 17, 8235]
HEADERS = {"X-API-Key": API_KEY} if API_KEY else {}


def fetch_latest_for_station(station_id):
    """Fetch latest PM2.5 and PM10 readings for a station from OpenAQ v3."""
    url = f"https://api.openaq.org/v3/locations/{station_id}/latest"
    resp = requests.get(url, headers=HEADERS, timeout=20)
    resp.raise_for_status()
    results = resp.json().get("results", [])

    meta_url = f"https://api.openaq.org/v3/locations/{station_id}/sensors"
    meta_resp = requests.get(meta_url, headers=HEADERS, timeout=20)
    meta_resp.raise_for_status()
    sensors = meta_resp.json().get("results", [])

    sensor_param = {}
    for s in sensors:
        sid = s.get("id")
        param = (s.get("parameter") or {}).get("name", "").lower()
        if sid and param in ("pm25", "pm10"):
            sensor_param[sid] = param

    buckets = {}
    for r in results:
        sid = r.get("sensorsId")
        param = sensor_param.get(sid)
        value = r.get("value")
        dt_str = (r.get("datetime") or {}).get("utc")

        if not param or value is None or not dt_str:
            continue

        # Convert UTC to IST to match `timestamp_ist` in Neon
        dt_utc = datetime.fromisoformat(dt_str.replace("Z", "+00:00"))
        dt_ist = dt_utc.astimezone(IST).replace(minute=0, second=0, microsecond=0, tzinfo=None)

        if dt_ist not in buckets:
            buckets[dt_ist] = {"pm25": None, "pm10": None}
        buckets[dt_ist][param] = value

    return buckets


def main():
    if not DATABASE_URL:
        raise ValueError("DATABASE_URL environment variable is not set.")

    conn = psycopg2.connect(DATABASE_URL)
    total_upserted = 0

    try:
        with conn.cursor() as cur:
            for station_id in STATIONS:
                try:
                    buckets = fetch_latest_for_station(station_id)
                    synced = 0

                    for hour_ts, vals in buckets.items():
                        cur.execute(
                            """
                            INSERT INTO readings (station_id, timestamp_ist, pm25, pm10)
                            VALUES (%s, %s, %s, %s)
                            ON CONFLICT (station_id, timestamp_ist)
                            DO UPDATE SET
                                pm25 = COALESCE(EXCLUDED.pm25, readings.pm25),
                                pm10 = COALESCE(EXCLUDED.pm10, readings.pm10);
                            """,
                            (station_id, hour_ts, vals["pm25"], vals["pm10"]),
                        )
                        synced += 1

                    conn.commit()
                    total_upserted += synced
                    print(f"Station {station_id}: synced {synced} latest hour bucket(s)")

                except Exception as e:
                    conn.rollback()
                    print(f"Station {station_id} skipped: {e}")

        print(f"Done. Upserted {total_upserted} station-hour rows into Neon.")
    finally:
        conn.close()


if __name__ == "__main__":
    main()