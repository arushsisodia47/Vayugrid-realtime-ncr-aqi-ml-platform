import os
import time
from datetime import datetime, timedelta, timezone
import pandas as pd
import requests
from dotenv import load_dotenv

load_dotenv()
API_KEY = os.getenv("OPENAQ_API_KEY")
if not API_KEY:
    raise ValueError("OPENAQ_API_KEY not found in .env!")

HEADERS = {"X-API-Key": API_KEY}
BASE_URL = "https://api.openaq.org/v3"

STATIONS = {
    10908: ("Sector 11, Faridabad", "Faridabad"),
    10820: ("Sector 30, Faridabad", "Faridabad"),
    10920: ("NIT, Faridabad", "Faridabad"),
    17: ("R K Puram, Delhi", "Delhi"),
    10487: ("Anand Vihar, Delhi", "Delhi"),
    8235: ("Jahangirpuri, Delhi", "Delhi"),
}
WANTED = {"pm25", "pm10", "no2", "so2", "co"}

# Last 12 months
end_dt = datetime.now(timezone.utc)
start_dt = end_dt - timedelta(days=365)
DATE_FROM = start_dt.strftime("%Y-%m-%dT%H:%M:%SZ")
DATE_TO = end_dt.strftime("%Y-%m-%dT%H:%M:%SZ")

os.makedirs("data/raw", exist_ok=True)


def get_sensors(loc_id):
    r = requests.get(f"{BASE_URL}/locations/{loc_id}", headers=HEADERS, timeout=30)
    r.raise_for_status()
    data = r.json()["results"][0]
    sensors = {}
    for s in data.get("sensors", []):
        p = s.get("parameter", {}).get("name")
        if p in WANTED:
            sensors[p] = s["id"]
    return sensors


def fetch_sensor_hourly(sensor_id):
    rows = []
    page = 1
    while True:
        r = requests.get(
            f"{BASE_URL}/sensors/{sensor_id}/hours",
            headers=HEADERS,
            params={
                "datetime_from": DATE_FROM,
                "datetime_to": DATE_TO,
                "limit": 1000,
                "page": page,
            },
            timeout=30,
        )
        if r.status_code == 429:
            print("   Rate limited, sleeping 10s...")
            time.sleep(10)
            continue
        r.raise_for_status()
        results = r.json().get("results", [])
        if not results:
            break
        for item in results:
            ts = item["period"]["datetimeFrom"]["utc"]
            val = item.get("value")
            rows.append((ts, val))
        if len(results) < 1000:
            break
        page += 1
        time.sleep(0.3)
    return rows


def main():
    for loc_id, (name, city) in STATIONS.items():
        print(f"\nFetching {name} (ID: {loc_id})...")
        sensors = get_sensors(loc_id)
        station_df = None
        for param, sensor_id in sensors.items():
            print(f"  - {param} (sensor {sensor_id})...", end=" ", flush=True)
            data = fetch_sensor_hourly(sensor_id)
            print(f"{len(data)} rows")
            if not data:
                continue
            df = pd.DataFrame(data, columns=["datetime_utc", param])
            df = df.drop_duplicates(subset=["datetime_utc"])
            if station_df is None:
                station_df = df
            else:
                station_df = station_df.merge(df, on="datetime_utc", how="outer")

        if station_df is not None:
            station_df["station_id"] = loc_id
            station_df["station_name"] = name
            station_df["city"] = city
            out_path = f"data/raw/station_{loc_id}.csv"
            station_df.sort_values("datetime_utc").to_csv(out_path, index=False)
            print(f"  Saved -> {out_path} ({len(station_df)} total hours)")
        else:
            print(f"  WARNING: No data returned for {name}")


if __name__ == "__main__":
    main()