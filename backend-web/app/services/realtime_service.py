import asyncio
import json
import logging
import threading
from typing import Callable

from ..helpers import utc_iso

logger = logging.getLogger("paysplit.realtime")

DEFAULT_QUEUE_MAXSIZE = 100


class RealtimeBroker:
    """Thread-safe in-memory SSE pub/sub broker keyed by user ID plus an admin channel."""

    def __init__(self, max_queue_size: int = DEFAULT_QUEUE_MAXSIZE) -> None:
        self._max_queue_size = max_queue_size
        self._lock = threading.Lock()
        self._user_subscribers: dict[int, set[tuple[asyncio.AbstractEventLoop, asyncio.Queue]]] = {}
        self._admin_subscribers: set[tuple[asyncio.AbstractEventLoop, asyncio.Queue]] = set()

    def subscribe(self, *, user_id: int, role: str = "user") -> tuple[asyncio.Queue, Callable[[], None]]:
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue = asyncio.Queue(maxsize=self._max_queue_size)
        entry = (loop, queue)
        clean_user_id = int(user_id)
        is_admin = str(role or "").strip().lower() in {"admin", "super_admin"}

        with self._lock:
            self._user_subscribers.setdefault(clean_user_id, set()).add(entry)
            if is_admin:
                self._admin_subscribers.add(entry)

        def unsubscribe() -> None:
            with self._lock:
                user_set = self._user_subscribers.get(clean_user_id)
                if user_set is not None:
                    user_set.discard(entry)
                    if not user_set:
                        self._user_subscribers.pop(clean_user_id, None)
                if is_admin:
                    self._admin_subscribers.discard(entry)

        return queue, unsubscribe

    @staticmethod
    def _enqueue(queue: asyncio.Queue, event: dict) -> None:
        if queue.full():
            try:
                queue.get_nowait()
            except asyncio.QueueEmpty:
                pass
        try:
            queue.put_nowait(event)
        except asyncio.QueueFull:
            pass

    def publish(
        self,
        *,
        event_type: str,
        user_id: int | None = None,
        notify_admins: bool = True,
        data: dict | None = None,
    ) -> dict:
        payload = {
            "type": event_type,
            "userId": int(user_id) if user_id is not None else None,
            "timestamp": utc_iso(),
            "data": data or {},
        }

        targets: list[tuple[asyncio.AbstractEventLoop, asyncio.Queue]] = []
        seen_queue_ids: set[int] = set()

        with self._lock:
            if user_id is not None:
                for entry in self._user_subscribers.get(int(user_id), ()):
                    q_id = id(entry[1])
                    if q_id not in seen_queue_ids:
                        seen_queue_ids.add(q_id)
                        targets.append(entry)
            if notify_admins:
                for entry in self._admin_subscribers:
                    q_id = id(entry[1])
                    if q_id not in seen_queue_ids:
                        seen_queue_ids.add(q_id)
                        targets.append(entry)

        if not targets:
            return payload

        try:
            running_loop = asyncio.get_running_loop()
        except RuntimeError:
            running_loop = None

        for loop, queue in targets:
            if loop.is_closed():
                continue
            try:
                if running_loop is loop:
                    self._enqueue(queue, payload)
                else:
                    loop.call_soon_threadsafe(self._enqueue, queue, payload)
            except RuntimeError as exc:
                logger.debug("Skipping closed SSE loop delivery: %s", exc)

        return payload

    def subscriber_counts(self) -> dict[str, int]:
        with self._lock:
            return {
                "users": sum(len(entries) for entries in self._user_subscribers.values()),
                "admins": len(self._admin_subscribers),
            }

    def clear(self) -> None:
        with self._lock:
            self._user_subscribers.clear()
            self._admin_subscribers.clear()


realtime_broker = RealtimeBroker()


def publish_user_event(
    user_id: int,
    event_type: str,
    *,
    data: dict | None = None,
    notify_admins: bool = True,
) -> dict:
    """Publish a domain event to a user's active SSE streams (and admins by default)."""
    return realtime_broker.publish(
        event_type=event_type,
        user_id=user_id,
        notify_admins=notify_admins,
        data=data,
    )


def publish_admin_event(
    event_type: str,
    *,
    user_id: int | None = None,
    data: dict | None = None,
) -> dict:
    """Publish an admin-channel event (optionally scoped with metadata for a target user)."""
    return realtime_broker.publish(
        event_type=event_type,
        user_id=user_id if user_id is not None else None,
        notify_admins=True,
        data=data,
    )


def format_sse_frame(event_name: str, payload: dict) -> str:
    return f"event: {event_name}\ndata: {json.dumps(payload, separators=(',', ':'))}\n\n"
