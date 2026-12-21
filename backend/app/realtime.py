"""In-process pub/sub that pushes notifications to connected WebSocket clients.

Endpoints run in a worker thread, so publishing hands the send over to the event loop that owns
each socket. For several API replicas, swap this hub for Redis pub/sub behind the same interface.
"""

from __future__ import annotations

import asyncio
import logging
import threading
from collections import defaultdict

from fastapi import WebSocket

log = logging.getLogger(__name__)


class Hub:
    def __init__(self) -> None:
        self._clients: dict[int, set[tuple[asyncio.AbstractEventLoop, WebSocket]]] = defaultdict(set)
        self._lock = threading.Lock()

    def connect(self, user_id: int, ws: WebSocket) -> None:
        with self._lock:
            self._clients[user_id].add((asyncio.get_running_loop(), ws))

    def disconnect(self, user_id: int, ws: WebSocket) -> None:
        with self._lock:
            self._clients[user_id] = {c for c in self._clients[user_id] if c[1] is not ws}

    def online(self, user_id: int) -> int:
        return len(self._clients.get(user_id, ()))

    def publish(self, user_id: int, message: dict) -> None:
        with self._lock:
            targets = list(self._clients.get(user_id, ()))
        for loop, ws in targets:
            try:
                running = asyncio.get_running_loop()
            except RuntimeError:
                running = None
            if running is loop:
                loop.create_task(ws.send_json(message))
            else:
                asyncio.run_coroutine_threadsafe(ws.send_json(message), loop)


hub = Hub()
