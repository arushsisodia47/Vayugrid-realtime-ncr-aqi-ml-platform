import os
from datetime import datetime, timezone, timedelta
import requests
import psycopg2
from dotenv import load_dotenv

load_dotenv()

API_KEY = os.getenv("OPENAQ_API_KEY")
DATABASE_URL = os.getenv("DATABASE_URL")
IST = timezone(timedelta(hours=5, minutes=30))

STATIONS = [10908, 10820, 10920, 17, 10487, 8235]
HEADERS = {"X-API-Key": API_KEY} if API_KEY else {}


def fetch_latest_for_station(station_id):
    url = f"https://api.openaq.org/v3/locations/{station_id}/latest"
    resp = requests.get(url, headers=HEADERS, timeout=20)
    resp.raise_for_status()
    results = resp.json().get("results", [])

    meta_url = f"https://api.openaq.org/v3/locations/{station_id}/sensors"
    meta_resp = requests.get(meta_url, headers=HEADERS, timeout=20)
    meta_resp.raise_for_status()
    sensor_map = {
        s["id"]: s["parameter"]["name"].lower()
        for s in meta_resp.json().get("results", [])
    }

    buckets = {}
    for item in results:
        param = sensor_map.get(item.get("sensorsId"))
        if param not in {"pm25", "pm10", "no2", "so2", "co"}:
            continue
        dt_utc = item.get("datetime", {}).get("utc")
        val = item.get("value")
        if not dt_utc or val is None or val < 0:
            continue
        dt_ist = datetime.fromisoformat(dt_utc.replace("Z", "+00:00")).astimezone(IST)
        hour_key = dt_ist.replace(minute=0, second=0, microsecond=0).replace(tzinfo=None)
        buckets.setdefault(hour_key, {})[param] = float(val)

    return buckets


def main():
    if not DATABASE_URL:
        raise ValueError("DATABASE_URL is missing in environment.")

    conn = psycopg2.connect(DATABASE_URL)
    cur = conn.cursor()
    inserted = 0

    for sid in STATIONS:
        try:
            buckets = fetch_latest_for_station(sid)
            for ts_ist, vals in buckets.items():
                cur.execute(
                    """
                    INSERT INTO readings (station_id, timestamp_ist, pm25, pm10, no2, so2, co)
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (station_id, timestamp_ist) DO UPDATE SET
                        pm25 = COALESCE(EXCLUDED.pm25, readings.pm25),
                        pm10 = COALESCE(EXCLUDED.pm10, readings.pm10),
                        no2  = COALESCE(EXCLUDED.no2,  readings.no2),
                        so2  = COALESCE(EXCLUDED.so2,  readings.so2),
                        co   = COALESCE(EXCLUDED.co,   readings.co);
                    """,
                    (
                        sid,
                        ts_ist,
                        vals.get("pm25"),
                        vals.get("pm10"),
                        vals.get("no2"),
                        vals.get("so2"),
                        vals.get("co"),
                    ),
                )
                inserted += 1
            print(f"Station {sid}: synced {len(buckets)} latest hour bucket(s)")
        except Exception as e:
            print(f"Station {sid} skipped: {e}")

    conn.commit()
    cur.close()
    conn.close()
    print(f"Done. Upserted {inserted} station-hour rows into Neon.")


if __name__ == "__main__":
    main()