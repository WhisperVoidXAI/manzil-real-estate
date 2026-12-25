"""Pack the backend, its pure-Python dependencies and a freshly seeded database for the browser demo.

Usage: python demo/build.py   (writes frontend/public/demo/backend.zip and backend.json)
"""

import hashlib
import json
import os
import sqlite3
import subprocess
import sys
import tempfile
import zipfile
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND = ROOT / "backend"
OUT = ROOT / "frontend" / "public" / "demo"
PREFIX = "MANZIL"
# Pyodide already ships FastAPI, SQLAlchemy, Pydantic and NumPy. These four are pure Python.
EXTRA = ["pydantic-settings==2.11.0", "python-dotenv==1.1.1", "pyjwt==2.10.1", "email-validator==2.3.0"]


def seed(db: Path) -> None:
    env = {
        **os.environ,
        f"{PREFIX}_DATABASE_URL": f"sqlite:///{db.as_posix()}",
        f"{PREFIX}_AI_PROVIDER": "mock",
        "PYTHONDONTWRITEBYTECODE": "1",
    }
    code = (
        # Fewer hash rounds than the real app: the demo passwords are public and Python is slower in the browser.
        "from app import security\nsecurity._ITERATIONS = 1000\n"
        "from app.db import Base, SessionLocal, engine\nfrom app.seed import seed\n"
        "Base.metadata.create_all(engine)\nwith SessionLocal() as db:\n    seed(db)\n"
    )
    subprocess.run([sys.executable, "-c", code], cwd=BACKEND, env=env, check=True)
    con = sqlite3.connect(db)
    con.execute("VACUUM")
    con.close()


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    today = date.today().isoformat()
    with tempfile.TemporaryDirectory() as tmp:
        site, db = Path(tmp) / "site", Path(tmp) / "demo.db"
        pip = [sys.executable, "-m", "pip", "install", "-q", "--no-deps", "--no-compile", "--target", str(site)]
        subprocess.run([*pip, *EXTRA], check=True)
        seed(db)
        with zipfile.ZipFile(OUT / "backend.zip", "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
            for base in (BACKEND, site):
                for f in sorted(base.rglob("*.py")):
                    rel = f.relative_to(base)
                    if base is site or rel.parts[0] == "app":
                        z.write(f, rel.as_posix())
            for f in sorted(site.glob("*.dist-info/*")):
                if f.name in ("METADATA", "LICENSE"):
                    z.write(f, f.relative_to(site).as_posix())
            z.write(ROOT / "demo" / "bridge.py", "bridge.py")
            z.write(db, "demo.db")
    data = (OUT / "backend.zip").read_bytes()
    info = {"version": hashlib.sha256(data).hexdigest()[:16], "as_of": today, "size": len(data)}
    (OUT / "backend.json").write_text(json.dumps(info), encoding="utf-8")
    print(info)


if __name__ == "__main__":
    main()
