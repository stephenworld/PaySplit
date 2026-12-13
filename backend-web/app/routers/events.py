import asyncio
from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse

from ..security import get_current_user
from ..services.realtime_service import format_sse_frame, realtime_broker

router = APIRouter(prefix="/events", tags=["events"])

HEARTBEAT_INTERVAL_SECONDS = 22.0


@router.get("/stream")
async def stream_events(
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    """Server-Sent Events stream for real-time user and admin dashboard updates."""
    user_id = int(current_user["id"])
    role = str(current_user.get("role") or "user")

    async def event_generator():
        queue, unsubscribe = realtime_broker.subscribe(user_id=user_id, role=role)
        try:
            yield ": connected\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    event = await asyncio.wait_for(
                        queue.get(),
                        timeout=HEARTBEAT_INTERVAL_SECONDS,
                    )
                    yield format_sse_frame(event["type"], event)
                except asyncio.TimeoutError:
                    yield ": ping\n\n"
                except asyncio.CancelledError:
                    break
        finally:
            unsubscribe()

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
