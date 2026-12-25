"""Runs the unmodified FastAPI app inside the browser (Pyodide) for the live demo.

There is no server and there are no threads here: requests arrive from JavaScript, go straight
into the ASGI app, and the SQLite file lives in the browser's memory. Each visitor has a private copy.
"""

import asyncio
import hashlib
import sqlite3
from datetime import date

import anyio.to_thread


async def _run_inline(func, *args, **_):
    return func(*args)


# FastAPI runs sync endpoints in a thread pool. The browser has no threads, so run them in place.
anyio.to_thread.run_sync = _run_inline

DB_PATH = "/demo/demo.db"


def _pbkdf2_hmac(name: str, password: bytes, salt: bytes, iterations: int, dklen: int | None = None) -> bytes:
    """PBKDF2 (RFC 8018). Python in the browser is built without OpenSSL, which normally provides it."""
    block = hashlib.new(name).block_size
    key = (hashlib.new(name, password).digest() if len(password) > block else password).ljust(block, b"\0")
    inner = hashlib.new(name, bytes(b ^ 0x36 for b in key))
    outer = hashlib.new(name, bytes(b ^ 0x5C for b in key))

    def mac(data: bytes) -> bytes:
        i, o = inner.copy(), outer.copy()
        i.update(data)
        o.update(i.digest())
        return o.digest()

    size = inner.digest_size
    dklen = dklen or size
    out = b""
    for n in range(1, -(-dklen // size) + 1):
        u = mac(salt + n.to_bytes(4, "big"))
        total = int.from_bytes(u, "big")
        for _ in range(iterations - 1):
            u = mac(u)
            total ^= int.from_bytes(u, "big")
        out += total.to_bytes(size, "big")
    return out[:dklen]


if not hasattr(hashlib, "pbkdf2_hmac"):
    hashlib.pbkdf2_hmac = _pbkdf2_hmac


def move_dates(days: int) -> None:
    """Shift every date in the database, so "today" and "last 30 days" stay true long after the build."""
    if days <= 0:
        return
    from app.db import Base
    from sqlalchemy import Date, DateTime

    con = sqlite3.connect(DB_PATH)
    for table in Base.metadata.sorted_tables:
        cols = [c.name for c in table.columns if isinstance(c.type, (Date, DateTime))]
        if cols:
            sets = ", ".join(f'"{c}" = date("{c}", \'+{days} days\') || substr("{c}", 11)' for c in cols)
            con.execute(f'UPDATE "{table.name}" SET {sets}')  # NULL stays NULL
    con.commit()
    con.close()


def start(as_of: str) -> str:
    """Prepare the data and load the app. Returns the day the data is now valid for."""
    import app.models  # noqa: F401  (registers the tables)

    today = date.today()
    move_dates((today - date.fromisoformat(as_of)).days)

    from app import security
    from app.main import app as application

    security._ITERATIONS = 1000  # sign-up stays quick; this copy of the data never leaves the visitor's browser

    global _app
    _app = application
    return max(today.isoformat(), as_of)


async def http(method: str, path: str, query: str, headers: list, body: bytes) -> tuple[int, list, bytes]:
    out = {"status": 500, "headers": []}
    chunks: list[bytes] = []
    sent = False
    done = asyncio.Event()

    async def receive():
        nonlocal sent
        if not sent:
            sent = True
            return {"type": "http.request", "body": body, "more_body": False}
        await done.wait()
        return {"type": "http.disconnect"}

    async def send(message):
        if message["type"] == "http.response.start":
            out["status"] = message["status"]
            out["headers"] = [[k.decode(), v.decode("latin-1")] for k, v in message["headers"]]
        elif message["type"] == "http.response.body":
            chunks.append(message.get("body", b""))
            if not message.get("more_body"):
                done.set()

    await _app(
        {
            "type": "http",
            "asgi": {"version": "3.0"},
            "http_version": "1.1",
            "method": method,
            "scheme": "https",
            "path": path,
            "raw_path": path.encode(),
            "query_string": query.encode(),
            "root_path": "",
            "headers": [(k.lower().encode(), v.encode("latin-1")) for k, v in headers],
            "client": ("127.0.0.1", 0),
            "server": ("demo", 443),
        },
        receive,
        send,
    )
    return out["status"], out["headers"], b"".join(chunks)


_sockets: dict[int, asyncio.Queue] = {}


async def socket(sid: int, path: str, query: str, emit) -> None:
    """Run one WebSocket connection. ``emit(kind, text)`` delivers open, message and close events."""
    queue = _sockets[sid] = asyncio.Queue()
    queue.put_nowait({"type": "websocket.connect"})

    async def send(message):
        kind = message["type"]
        if kind == "websocket.accept":
            emit("open", "")
        elif kind == "websocket.send":
            emit("message", message.get("text") or "")
        elif kind == "websocket.close":
            emit("close", "")

    try:
        await _app(
            {
                "type": "websocket",
                "asgi": {"version": "3.0"},
                "scheme": "wss",
                "path": path,
                "raw_path": path.encode(),
                "query_string": query.encode(),
                "root_path": "",
                "headers": [],
                "subprotocols": [],
                "client": ("127.0.0.1", 0),
                "server": ("demo", 443),
            },
            queue.get,
            send,
        )
    finally:
        _sockets.pop(sid, None)
        emit("close", "")


def socket_input(sid: int, text: str | None) -> None:
    queue = _sockets.get(sid)
    if queue is None:
        return
    if text is None:
        queue.put_nowait({"type": "websocket.disconnect", "code": 1000})
    else:
        queue.put_nowait({"type": "websocket.receive", "text": text})
