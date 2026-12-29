# Tempest Dashboard

A dark-themed web dashboard for the [WeatherFlow Tempest](https://weatherflow.com/tempest-weather-system/) 
personal weather station, built with Flask and Chart.js.

Reads from the SQLite database populated by [tempest-logger](https://github.com/stetho/tempest-logger),
enriches the raw data with calculations from [tempest-analytics](https://github.com/stetho/tempest-analytics),
and presents everything in a tabbed, auto-refreshing interface.

![Tempest Dashboard](docs/screenshot.png)

## Features

- **Live conditions** — temperature, humidity, wind, pressure, UV, rain and lightning
  updated every 5 minutes
- **13 tabbed views** — Current, Temperature, Air Quality, Wind, Pressure, Solar,
  Rain, Lightning, Records, History, Models, Camera, Microclimate
- **24-hour charts** — temperature, wind, pressure, solar radiation and particulates
- **Derived analytics** — Zambretti forecast, Beaufort scale, clear sky index, frost
  risk, thermal comfort, gust factor, antecedent rainfall index and more
- **Rain prediction** — a Naive Bayes model trained on your own station's history
- **Records** — all-time, daily and seasonal records
- **History** — how unusual the latest day and each month were against the
  1961-1990 and 1991-2020 climates, from ERA5
- **Model scoreboard** — how the rain predictions do on weather they hadn't seen,
  next to simple guesses
- **Air quality** — optional, from a [tempest-air](https://github.com/stetho/tempest-air) sensor
- **Camera and timelapse** — optional, from [tempest-camera](https://github.com/stetho/tempest-camera)
- **Home Assistant endpoint** — readings and derived analytics in one JSON payload
- **Lightning safety** — real-time risk level and plain-English safety advice
- **Responsive** — works on mobile and desktop
- **Dark theme** — easy on the eyes at any time of day

## Requirements

- Python 3.12+
- A running [tempest-logger](https://github.com/stetho/tempest-logger) instance
  with data in its SQLite database
- Docker and Docker Compose (for deployment)


## Local Development

**1. Clone the repository**

```bash
git clone https://github.com/stetho/tempest-dashboard.git
cd tempest-dashboard
```

**2. Create a virtual environment**

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

**3. Install the analytics library**

```bash
pip install -e ../tempest-analytics
```

**4. Copy the database from your logger**

The dashboard expects the logger's SQLite database at:
`../tempest-logger/data/tempest.db`

For local development, copy it from your server:

```bash
scp user@yourserver:/data/tempest-logger/data/tempest.db \
    ../tempest-logger/data/tempest.db
```

**5. Run the development server**

The air quality database defaults to a path under `/data`, so point it somewhere
writable:

```bash
export AIR_DB_PATH=./air.db
python app.py
```

Open [http://127.0.0.1:5000](http://127.0.0.1:5000) in your browser.

## Configuration

Set these under `environment:` in `docker-compose.yml`. For local development,
`export` them before running `app.py`; it doesn't read a `.env` file.

| Variable | Default | What it does |
|---|---|---|
| `STATION_NAME` | `Tempest` | Name shown in the header and page title |
| `DEFAULT_UNITS` | `uk` | Units for first-time visitors: `uk` (°C, mph, mb, mm), `us` (°F, mph, inHg, in) or `metric` (°C, km/h, hPa, mm). Visitors can switch in the header; their choice is kept in the browser |
| `STATION_LATITUDE` / `STATION_LONGITUDE` | `51.5` / `-0.1` | Station location, used for solar, UV, pollen and model comparisons |
| `ANALYTICS_SCRIPT` / `ANALYTICS_SITE` | unset | Optional analytics tag: the script URL and its `data-site` ID (for example Bearlytics). Leave both unset for no tracking |
| `DB_PATH` | `../tempest-logger/data/tempest.db` | tempest-logger's SQLite database |
| `POLL_INTERVAL_SECONDS` | `600` | Seconds between observations. Match tempest-logger's setting |
| `CLIMATE_CACHE_PATH` | `climate_cache.json` beside `DB_PATH` | Where the downloaded climate archive is kept. Delete the file to download it again |
| `RAIN_CORRECTION` | `1` | Rain amounts are multiplied by this everywhere, including the API. Use it if your station reads high or low against official gauges, for example `0.45`. The stored readings aren't changed |
| `RAIN_CORRECTION_UNTIL` | unset | First full day after a recalibration, such as `2027-01-15`. Rain from then on isn't corrected |
| `HEATWAVE_THRESHOLD` | `28.0` | Heatwave threshold in °C. The Met Office value varies by county |
| `CAMERA_PATH` | `/camera/latest.jpg` | Latest image from tempest-camera. Timelapses are read from `timelapse/` beside it |
| `AIR_DB_PATH` | `/data/tempest-air/air.db` | Where readings from tempest-air are stored |
| `AIR_INGEST_SECRET` | unset | Shared secret for tempest-air, matching its `INGEST_SECRET`. While unset, all readings are rejected |

The API always returns UK units (°C, mph, mb, mm, miles). Unit conversion happens in the browser only, so Home Assistant and other API clients are unaffected.

## Deployment

The dashboard runs as a Docker container alongside the logger on the same host,
sharing the logger's database via a bind mount. Check that the paths under
`volumes:` in `docker-compose.yml` match where your logger and camera store their data.

**1. Clone onto your server**

```bash
git clone https://github.com/stetho/tempest-dashboard.git
cd tempest-dashboard
```

**2. Build and start**

```bash
docker compose up -d --build
```

The dashboard will be available on port 5001. Put it behind a reverse proxy
(nginx, Caddy, or SWAG) for SSL and a proper subdomain.

## Project Structure

- `app.py` — Flask app, routes and analytics integration
- `db.py` — Database query functions
- `climate_store.py` — Downloads and keeps the climate archive for the History tab
- `air_db.py` — Air quality storage and AQI/DAQI calculations
- `templates/index.html` — Main dashboard template
- `static/css/dashboard.css` — Dark theme styles
- `static/js/dashboard.js` — Tab switching, data fetching and charts
- `static/js/units.js` — Unit conversion in the browser
- `Dockerfile`
- `docker-compose.yml`
- `docs/screenshot.png`

## API Endpoints

The dashboard exposes a simple JSON API:

| Endpoint | Description |
|---|---|
| `GET /api/current` | Latest observation enriched with derived analytics |
| `GET /api/history/24h` | Last 24 hours of observations for charting |
| `GET /api/ha` | Readings and derived analytics in one payload, for Home Assistant |
| `GET /api/records` | All-time, daily, dry spell and seasonal records |
| `GET /api/climate` | Latest day, months and daily series against the 1961-1990 and 1991-2020 climates |
| `GET /api/rain/summary` | Spell tracker and antecedent rainfall index |
| `GET /api/ml/rain` | Rain probability from the Naive Bayes model |
| `GET /api/ml/scoreboard` | Rain models scored on unseen weather, month by month, with what each says now. Reworked once a day in the background; returns `{"working": true}` until the first run finishes |
| `GET /api/storm` | Storm prediction from the last 3 hours of pressure |
| `GET /api/wind/rose` | 24 hours of wind in 16 compass points |
| `GET /api/fog` | Fog risk |
| `GET /api/comfort` | Outdoor comfort score |
| `GET /api/thermal-stress` | Heat stress risk |
| `GET /api/heatwave` | Heatwave status |
| `GET /api/solar-energy` | Solar energy received today |
| `GET /api/uv-exposure` | Today's UV dose and burn time estimates |
| `GET /api/uv-forecast` | Hourly UV forecast from Open-Meteo |
| `GET /api/pollen` | Pollen forecast from Open-Meteo |
| `GET /api/dispersion` | Pollution dispersion index |
| `GET /api/evapotranspiration` | Yesterday's evapotranspiration |
| `GET /api/microclimate` | Station readings compared with the Open-Meteo model |
| `GET /api/drying-forecast` | When washing will dry. Optional `?load_type=`: `light`, `medium` or `heavy` |
| `GET /api/air/current` | Latest air quality reading with AQI and DAQI |
| `GET /api/air/history/24h` | Last 24 hours of air quality readings |
| `POST /api/ingest/air` | Receives readings from tempest-air. Needs the `X-Air-Secret` header |
| `GET /camera/latest` | Latest camera image |
| `GET /camera/timelapse` | List of available timelapse dates |
| `GET /camera/timelapse/<date>` | Timelapse video for a date (`YYYYMMDD`) |

## Part of a Larger Project

| Phase | Repo | Description | Status |
|---|---|---|---|
| 1 | `tempest-logger` | Data collection service | ✅ Complete |
| 2 | `tempest-analytics` | Derived calculations library | ✅ Complete |
| 3 | `tempest-dashboard` | Web visualisation | ✅ Complete |
| 4 | `tempest-camera` | Camera integration | ✅ Complete |
| 5 | `tempest-alerts` | Threshold alerting service (Go) | 📋 Planned |

## License

MIT
