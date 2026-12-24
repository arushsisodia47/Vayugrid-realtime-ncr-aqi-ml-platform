import glob
import os
import pandas as pd
import psycopg2
from psycopg2.extras import execute_values
from dotenv import load_dotenv

load_dotenv()
DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    raise ValueError("DATABASE_URL not found in .env!")

os.makedirs("data/processed", exist_ok=True)
POLLUTANTS = ["pm25", "pm10", "no2", "so2", "co"]


def main():
    files = sorted(glob.glob("data/raw/station_*.csv"))
    if not files:
        raise FileNotFoundError("No CSVs found in data/raw/!")

    all_dfs = []
    print("=== Data Quality Summary ===")
    for f in files:
        df = pd.read_csv(f)
        # Convert UTC to IST (+5:30) and strip timezone for clean TIMESTAMP storage
        df["timestamp_ist"] = (
            pd.to_datetime(df["datetime_utc"], utc=True)
            .dt.tz_convert("Asia/Kolkata")
            .dt.tz_localize(None)
        )

        # Ensure all pollutant columns exist
        for col in POLLUTANTS:
            if col not in df.columns:
                df[col] = pd.NA
            else:
                df[col] = pd.to_numeric(df[col], errors="coerce")
                # Drop negative sensor glitches & extreme impossible spikes
                df.loc[df[col] < 0, col] = pd.NA

        # Drop rows where ALL pollutants are missing
        df = df.dropna(subset=POLLUTANTS, how="all").drop_duplicates(
            subset=["station_id", "timestamp_ist"]
        )

        station_name = df["station_name"].iloc[0]
        pm25_cov = df["pm25"].notna().mean() * 100
        print(f"  {station_name}: {len(df)} rows | PM2.5 coverage: {pm25_cov:.1f}%")
        all_dfs.append(df[["station_id", "station_name", "city", "timestamp_ist"] + POLLUTANTS])

    full_df = pd.concat(all_dfs, ignore_index=True)
    full_df.to_csv("data/processed/ncr_aqi_clean.csv", index=False)
    print(f"\nSaved combined CSV -> data/processed/ncr_aqi_clean.csv ({len(full_df)} rows)")

    # Connect & load into Neon PostgreSQL
    print("\nConnecting to Neon PostgreSQL...")
    conn = psycopg2.connect(DATABASE_URL)
    cur = conn.cursor()

    with open("sql/schema.sql", "r") as sf:
        cur.execute(sf.read())

    # Insert stations
    stations = full_df[["station_id", "station_name", "city"]].drop_duplicates()
    execute_values(
        cur,
        """
        INSERT INTO stations (station_id, station_name, city)
        VALUES %s
        ON CONFLICT (station_id) DO NOTHING
        """,
        list(stations.itertuples(index=False, name=None)),
    )

    # Insert readings (convert NaN to None for SQL NULL)
    readings_df = full_df[["station_id", "timestamp_ist"] + POLLUTANTS].copy()
    readings_df = readings_df.where(pd.notna(readings_df), None)
    rows = list(readings_df.itertuples(index=False, name=None))

    execute_values(
        cur,
        """
        INSERT INTO readings (station_id, timestamp_ist, pm25, pm10, no2, so2, co)
        VALUES %s
        ON CONFLICT (station_id, timestamp_ist) DO NOTHING
        """,
        rows,
        page_size=2000,
    )

    conn.commit()
    cur.close()
    conn.close()
    print(f"Loaded {len(rows)} readings into PostgreSQL successfully!")


if __name__ == "__main__":
    main()