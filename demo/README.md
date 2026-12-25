# Live demo

<https://whispervoidxai.github.io/manzil-real-estate/> runs the whole system without a server. The FastAPI backend in `backend/` starts unchanged inside a web worker, on
[Pyodide](https://pyodide.org) (Python compiled to WebAssembly), with a ready-made SQLite database.

| File | Job |
|---|---|
| `build.py` | Packs `backend/app`, four small pure-Python dependencies and a seeded database into `frontend/public/demo/backend.zip` |
| `bridge.py` | Runs in the browser: passes requests and WebSocket messages to the app, and moves the demo dates up to today |
| `finish.mjs` | Writes `404.html`, so reloading a page with an id in its address works on GitHub Pages |
| `frontend/public/demo/worker.js` | Loads Pyodide, starts the backend and saves the visitor's database in IndexedDB |
| `frontend/src/lib/demo.ts` | Sends API calls to the worker when `NEXT_PUBLIC_DEMO=1`, and to the normal API otherwise |

Each visitor has a private copy of the data. Nothing they type is sent anywhere, and "Start over" restores the original data.

Differences from a real deployment: passwords use fewer hash rounds, because Python is slower in the browser, and
notifications only reach the same browser tab.

## Build it locally

```bash
pip install -r backend/requirements.txt
python demo/build.py
cd frontend && npm ci
NEXT_PUBLIC_DEMO=1 NEXT_PUBLIC_BASE_PATH=/manzil-real-estate npm run build
NEXT_PUBLIC_BASE_PATH=/manzil-real-estate node ../demo/finish.mjs
```

Serve `frontend/out` under `/manzil-real-estate/`. The `Live demo` workflow does the same on every push to `main`.
