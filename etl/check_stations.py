import os
import requests
from dotenv import load_dotenv

load_dotenv()  # loads OPENAQ_API_KEY from .env

API_KEY = os.getenv("OPENAQ_API_KEY")
if not API_KEY:
    raise ValueError("OPENAQ_API_KEY not found in .env!")

HEADERS = {"X-API-Key": API_KEY}
BASE_URL = "https://api.openaq.org/v3"

TARGETS = ["Anand Vihar", "CRRI Mathura Road", "Jahangirpuri"]
WANTED = {"pm25", "pm10", "no2", "so2", "co"}

resp = requests.get(
    f"{BASE_URL}/locations",
    headers=HEADERS,
    params={"bbox": "77.05,28.50,77.35,28.78", "limit": 100},
    timeout=30,
)
resp.raise_for_status()

for loc in resp.json().get("results", []):
    name = loc.get("name", "")
    if any(t.lower() in name.lower() for t in TARGETS):
        params = sorted(
            {
                s["parameter"]["name"]
                for s in loc.get("sensors", [])
                if s.get("parameter", {}).get("name") in WANTED
            }
        )
        print(f"ID: {loc['id']} | {name} | Params ({len(params)}/5): {params}")