# Signal Desk

Local scan desk for NSE and BSE cash equities. A Python API pulls prices and history, scores them, and serves a React UI on one local port.

This is a research tool. It is not a forecast and not investment advice.

## Desks

| Desk | What it shows |
| --- | --- |
| **Volume** | Price move confirmed by relative volume, VolZ, Force, EMV, CMF, MFI, OBV, A/D, and related flow studies |
| **Technical** | Selectable signals — RSI, MACD, PPO, SMA 20/50, SMA 50/200, EMA 20, Stochastic, ADX, Aroon, %B, ROC, CCI, Williams %R |
| **Lab** | Donchian breakouts, coils, and accumulation bases |
| **Chart** | Support/resistance, trend, gaps, patterns, Fibonacci, and candles on ChartSchool-style read windows |
| **Candles** | Last 3 / 5 / 7 / 12 daily, weekly, and monthly candles as Bull / Bear / Flat, plus turn and lean filters |
| **Watchlist** | Named lists in a dropdown, saved in this browser. Since-added, 1-day, and 3-month averages, plus day / week / month / quarter / year / 3-year / 5-year high-low |

Boards render as dense scan tables (full-width rows). Hit **Refresh** to scan — nothing auto-runs on boot. Each desk keeps its own board cache until **Refresh** or **Clear all**.

### Tabs

| Desk | Tabs |
| --- | --- |
| Volume | Map · Bullish · Bearish · Spike |
| Technical | Map · Bullish · Bearish |
| Lab | Map · Bullish · Coil · Breakout |
| Chart | Map · Bullish · Bearish · Breakout · S/R · Fib |
| Candles | Map · Bullish · Bearish · Aligned · Turn↑ · Turn↓ · 2D↑ · Day↑ · Week↑ · Month↑ |

Convention: Title Case labels; overview tab is **Map**; bias tabs are **Bullish** / **Bearish**; Lab uses **Coil**.

### Book

Toolbar **Book** picks the scan universe:

| Group | Books |
| --- | --- |
| Nifty | Nifty 50 · Next 50 · 100 · 200 · 500 |
| Cap | Midcap 50/150 · Smallcap 50/250 · Microcap 250 · LargeMidcap 250 |
| BSE | Group A · Group B |
| Exchange | NSE All · BSE All |

### Timeframes

- **Volume · Technical · Lab · Candles:** Intraday **15m · 1H · 4H**, Swing **1D · 1W · 1M**, Long **3M · 6M · 1Y · 5Y**, then **Max**. Candles ignore the timeframe chips (fixed 3/5/7/12 D·W·M windows).
- **Chart:** Daily **6M · 1Y · 2Y · 3Y · 4Y · 5Y · 10Y**, Swing **2Y·W · 5Y·W**, Long **5Y·M · 10Y·W**.

### Common Search

Top-bar search opens a combined dossier (Volume · Technical · Lab · Chart) with **Day** (1-day window) and **Long** (5-year daily). The **NSE · BSE volume** table shows the last 15 sessions (Total, Avg50, Δ Tot/NSE/BSE, RVOL, Mix, Spike, Delivery).

## Data sources

- Price / OHLCV: Moneycontrol (Yahoo fallback)
- Books: official NSE constituent CSVs + BSE scrip list (`universe_dim.py`), refresh every Monday 07:00 IST while the server runs

## Run

Requires Python 3.11+ and Node.js (only needed the first time, to build the UI).

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

./launch.sh
```

`launch.sh` builds `web/dist` if it is missing, then starts the server. Open the URL it prints (default [http://127.0.0.1:8797](http://127.0.0.1:8797)). If 8797 is taken it tries the next port up to 8806. Stop with Ctrl+C.

`curl_cffi` is the only Python dependency (Yahoo TLS fingerprint).

Manual single-port start:

```bash
source .venv/bin/activate
cd web && npm install && npm run build && cd ..
python -u server.py
```

## Develop the UI

Two terminals:

```bash
source .venv/bin/activate
python3 -u server.py
```

```bash
cd web
npm install
npm run dev
```

UI: [http://127.0.0.1:5173](http://127.0.0.1:5173) (proxies `/api` → `:8797`). After UI changes for the single-port server, run `npm run build` inside `web/`.

Refresh the symbol universe on demand:

```bash
source .venv/bin/activate
python3 universe_dim.py --refresh
```

## Layout

```
server.py                 # HTTP API + desk scan logic
universe_dim.py           # NSE/BSE book builder (Monday refresh)
launch.sh                 # venv + build web/dist + start server
requirements.txt
data/
  universe_dim.json       # cached books
web/                      # React + Vite UI (source)
  src/components/         # desks, Book toolbar, ScanTable, CombinedDossier, …
static/                   # legacy fallback UI
```

## API (local)

| Endpoint | Purpose |
| --- | --- |
| `GET /api/sources` | Feed status + Book list |
| `GET /api/board` | Volume board |
| `GET /api/tech-board` | Technical board |
| `GET /api/sci-board` | Lab board |
| `GET /api/chart-board` | Chart board |
| `GET /api/candle-board` | Candles board |
| `GET /api/scan-progress` | Live Refresh progress (`?job=`) |
| `GET /api/volume` | Single-symbol volume study |
| `GET /api/symbol-dossier` | Combined search dossier (incl. NSE/BSE volume KPIs) |
| `GET /api/search?q=` | Symbol search |
| `POST /api/watchlist` | Quotes and ranges for the saved watchlist |
| `GET /api/cache/clear` | Clear runtime caches |
| `GET /api/universe` · `/api/universe/refresh` | Book status / force rebuild |

Add `&fresh=1` on board/dossier calls to bypass cache.

## Notes

- Needs network access for Moneycontrol, Yahoo, NSE, and BSE.
- For personal research only.
