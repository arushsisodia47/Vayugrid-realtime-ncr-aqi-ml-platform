# VayuGrid — Real-Time Delhi-NCR Air Quality & Forecasting Platform

An end-to-end air quality monitoring, analytics, and 24-hour $\text{PM}_{2.5}$ forecasting dashboard for **Delhi-NCR**, built on official **CPCB & HSPCB** station feeds via OpenAQ v3.

![Tech Stack](https://img.shields.io/badge/Stack-Python%20%7C%20PostgreSQL%20%7C%20Node.js%20%7C%20React-0f766e?style=flat-square)
![Automation](https://img.shields.io/badge/Sync-Hourly%20GitHub%20Actions-2563eb?style=flat-square)
![Region](https://img.shields.io/badge/Region-Delhi--NCR%20(5%20Stations)-d97706?style=flat-square)

---

## Live Links

- **Frontend Dashboard (Vercel):** https://vayugrid-realtime-ncr-aqi-ml-platfo.vercel.app
- **Backend API (Render):** https://vayugrid-api.onrender.com

---

## System Architecture

```text
OpenAQ v3 API (5 CPCB/HSPCB Stations)
        │
        ▼  (Hourly GitHub Actions Cron @ :15)
Python ETL (etl/update_live.py)
  • Converts UTC → IST (timestamp_ist)
  • Per-station rollback & idempotent UPSERT
        │
        ▼
Neon PostgreSQL (Cleaned Hourly Readings)
        │
        ▼
Node.js / Express REST API (backend/)
        │
        ▼
React + Vite + Recharts Dashboard (frontend/)
```

---

## Key Features

- **Latest Hourly Reading vs. Historical Aggregates:** Displays the latest single-hour synced reading (with exact IST timestamp) alongside 24-hour averages and 12-month historical baselines.
- **Live CPCB AQI & GRAP Status:** Calculates the official CPCB linear-interpolation AQI across $\text{PM}_{2.5}$, $\text{PM}_{10}$, $\text{NO}_2$, $\text{SO}_2$, and $\text{CO}$, with prominent pollutant detection and active GRAP stage advisories.
- **Automated Hourly Pipeline:** GitHub Actions workflow (`.github/workflows/update_aqi.yml`) syncs fresh readings into Neon PostgreSQL every hour automatically—even when no local server is running.
- **Monthly & Event Analytics:** Tracks 12-month Faridabad vs. Delhi $\text{PM}_{2.5}$ trends alongside **Diwali week** and **stubble-burning season (20 Oct–15 Nov)** spike comparisons.
- **24-Hour Forecast vs. Persistence Baseline:** Chronological 80/20 holdout evaluation reporting MAE and RMSE against a $t-24\text{h}$ persistence baseline.
- **Station Data Quality Audit:** Monitors 12-month hourly row counts and $\text{PM}_{2.5}$ / $\text{PM}_{10}$ completeness percentages across all 5 active stations.
- **Live IST Clock & Sync Freshness:** Displays a live `Asia/Kolkata` ticking clock and the exact timestamp of the latest synced database reading, complete with a slider-style dark/light mode toggle.

---

## Monitored Stations (5 Active Stations)

| City | Station | OpenAQ Location ID |
| :--- | :--- | :--- |
| Faridabad | Sector 11 | `10908` |
| Faridabad | Sector 30 | `10820` |
| Faridabad | NIT | `10920` |
| Delhi | R K Puram | `17` |
| Delhi | Jahangirpuri | `8235` |

---

## Project Structure

```text
Vayugrid-realtime-ncr-aqi-ml-platform/
├── .github/
│   └── workflows/
│       └── update_aqi.yml      # Hourly automated ETL workflow
├── backend/
│   └── server.js               # Express REST API connected to Neon PostgreSQL
├── etl/
│   └── update_live.py          # OpenAQ v3 ingestion & upsert script
├── frontend/
│   └── src/
│       └── App.jsx             # React + Recharts single-page dashboard
├── .gitignore
└── README.md
```

---

## Tech Stack

- **Data Pipeline:** Python 3.12, `requests`, `psycopg2-binary`, `python-dotenv`, OpenAQ v3 API
- **Database:** Neon PostgreSQL
- **Backend:** Node.js, Express.js
- **Frontend:** React, Vite, Recharts
- **Automation & Hosting:** GitHub Actions, Render (Backend), Vercel (Frontend)

---

## Local Setup

### 1. Clone the Repository
```bash
git clone https://github.com/arushsisodia47/Vayugrid-realtime-ncr-aqi-ml-platform.git
cd Vayugrid-realtime-ncr-aqi-ml-platform
```

### 2. Configure Environment Variables
Create a `.env` file in the project root (and inside `backend/` if running locally):

```env
DATABASE_URL=postgresql://your-neon-connection-string
OPENAQ_API_KEY=your-openaq-api-key
```

### 3. Run the Live ETL Sync
```bash
python etl/update_live.py
```

### 4. Start the Backend API
```bash
cd backend
npm install
node server.js
```

### 5. Start the Frontend Dashboard
In a separate terminal:
```bash
cd frontend
npm install
npm run dev
```

---

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/overview?station=...&pollutant=...` | Live AQI, GRAP stage, 24h average, poor days, and completeness |
| `GET` | `/api/stations` | 7-day mean $\text{PM}_{2.5}$ and 12-month completeness for all 5 stations |
| `GET` | `/api/timeseries?station=...&pollutant=...&days=...` | Historical concentration time series |
| `GET` | `/api/trends` | Monthly mean $\text{PM}_{2.5}$ comparison (Faridabad vs. Delhi) |
| `GET` | `/api/events?station=...` | Diwali week and stubble-burning season spike analysis |
| `GET` | `/api/forecast` | 24h forecast metrics, baseline comparison, and last 48h actuals |

---

## GitHub Actions Automation

To enable automated hourly database updates, add these two repository secrets under **Settings → Secrets and variables → Actions**:

- `DATABASE_URL` — Full Neon connection string (must start directly with `postgresql://`, no `DATABASE_URL=` prefix or quotes).
- `OPENAQ_API_KEY` — Your OpenAQ v3 API key.

The workflow runs automatically every hour at `:15` (`cron: "15 * * * *"`) and can also be triggered manually via **Actions → Update Live NCR AQI → Run workflow**.