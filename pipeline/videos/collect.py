"""Collect the session streams of the official channel → `forum-data/hcdn_youtube_sesiones.json`.

    python -m pipeline.videos.collect            # adds new streams, keeps what was already collected
    python -m pipeline.videos.collect --refresh  # fetches every stream again

The only networked step of stage `videos` (the stage itself is a pure function of this file).
It lists the "En vivo" tab of youtube.com/@diputados.argentina with the same requests the web
page makes (page HTML, then `youtubei/v1/browse` continuations) and, for every title that names a
session (`SESIÓN …`, `ASAMBLEA LEGISLATIVA …`), asks `youtubei/v1/player` for the live broadcast
start and the archived length. YouTube answers these to plain HTTP clients (unlike the HCDN sites).

Stored per video: `id`, `titulo`, `inicio` (UTC start of the broadcast, `startTimestamp`),
`fin_vivo` (`endTimestamp`: the end of the broadcast, NOT of this archive: a stream longer than
~12 h is archived in parts and part 1 ends at start + `duracion`) and `duracion` (seconds of the
archive). A stream still live is skipped: its length is not final.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

from pipeline import paths

CHANNEL = "https://www.youtube.com/@diputados.argentina"
API = "https://www.youtube.com/youtubei/v1/"
HEADERS = {"User-Agent": "Mozilla/5.0", "Accept-Language": "es-419,es;q=0.9"}
PAUSE_S = 0.25
ES_SESION = re.compile(r"sesi[oó]n|asamblea", re.IGNORECASE)
_VERSION = re.compile(r'"INNERTUBE_CLIENT_VERSION":"([^"]+)"')
_INITIAL = re.compile(r"var ytInitialData = (\{.*?\});</script>", re.DOTALL)


def _request(url: str, body: dict[str, Any] | None = None) -> bytes:
    data = None if body is None else json.dumps(body).encode()
    headers = HEADERS if body is None else {**HEADERS, "Content-Type": "application/json"}
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=headers), timeout=30) as response:
                return response.read()
        except OSError:
            if attempt == 2:
                raise
            time.sleep(2 * (attempt + 1))
    raise AssertionError("unreachable")


def _items(node: Any) -> Iterator[tuple[str, str] | str]:
    """Videos of a channel grid as (id, title), and the continuation token as a bare str.
    The page header has continuation renderers of its own (description panel): skipped."""
    if isinstance(node, dict):
        if "videoRenderer" in node:
            renderer = node["videoRenderer"]
            yield renderer["videoId"], "".join(run["text"] for run in renderer["title"]["runs"])
        elif "lockupViewModel" in node:
            lockup = node["lockupViewModel"]
            yield lockup["contentId"], lockup["metadata"]["lockupMetadataViewModel"]["title"]["content"]
        elif "continuationItemRenderer" in node:
            yield node["continuationItemRenderer"]["continuationEndpoint"]["continuationCommand"]["token"]
        else:
            for key, value in node.items():
                if key != "header":
                    yield from _items(value)
    elif isinstance(node, list):
        for value in node:
            yield from _items(value)


def list_streams() -> tuple[list[tuple[str, str]], dict[str, Any]]:
    """Every stream of the channel, newest first, and the client context for later API calls."""
    html = _request(f"{CHANNEL}/streams").decode("utf-8")
    context = {"client": {"clientName": "WEB", "clientVersion": _VERSION.search(html)[1], "hl": "es-419", "gl": "AR"}}
    found: list[tuple[str, str]] = []
    page: Any = json.loads(_INITIAL.search(html)[1])
    while True:
        token = None
        for item in _items(page):
            if isinstance(item, str):
                token = item
            else:
                found.append(item)
        if token is None:
            return found, context
        time.sleep(PAUSE_S)
        page = json.loads(_request(API + "browse?prettyPrint=false", {"context": context, "continuation": token}))


def details(video_id: str, context: dict[str, Any]) -> dict[str, Any] | None:
    """Broadcast start, end and archive length; None while live or when YouTube gives no broadcast data."""
    player = json.loads(_request(API + "player?prettyPrint=false", {"context": context, "videoId": video_id}))
    live = player.get("microformat", {}).get("playerMicroformatRenderer", {}).get("liveBroadcastDetails") or {}
    length = player.get("videoDetails", {}).get("lengthSeconds")
    if live.get("isLiveNow") or not live.get("startTimestamp") or not length:
        return None
    return {"inicio": live["startTimestamp"], "fin_vivo": live.get("endTimestamp"), "duracion": int(length)}


def collect(bundle_path: Path = paths.VIDEOS_BUNDLE_PATH, refresh: bool = False) -> dict[str, int]:
    previous = {}
    if bundle_path.exists() and not refresh:
        previous = {video["id"]: video for video in json.loads(bundle_path.read_text(encoding="utf-8"))["videos"]}
    streams, context = list_streams()
    videos, stats = [], {"streams": len(streams), "sesiones": 0, "nuevos": 0, "sin_datos": 0}
    for video_id, titulo in streams:
        if not ES_SESION.search(titulo):
            continue
        stats["sesiones"] += 1
        known = previous.get(video_id)
        if known is None:
            time.sleep(PAUSE_S)
            data = details(video_id, context)
            if data is None:
                stats["sin_datos"] += 1
                continue
            stats["nuevos"] += 1
            known = {"id": video_id, **data}
        videos.append({**known, "titulo": titulo})
    videos.sort(key=lambda video: (video["inicio"], video["id"]))
    bundle = {"source": f"{CHANNEL}/streams", "fetched": datetime.now(timezone.utc).isoformat(timespec="seconds"),
              "videos": [{key: video[key] for key in ("id", "titulo", "inicio", "fin_vivo", "duracion")} for video in videos]}
    bundle_path.write_text(json.dumps(bundle, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    return stats


def main(argv: list[str] | None = None) -> None:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(prog="python -m pipeline.videos.collect", description=__doc__.splitlines()[0])
    parser.add_argument("--refresh", action="store_true", help="fetch every stream again instead of reusing the bundle")
    args = parser.parse_args(argv)
    stats = collect(refresh=args.refresh)
    print(f"videos: {paths.VIDEOS_BUNDLE_PATH}")
    for name, value in stats.items():
        print(f"  {name:<12}{value:>6}")


if __name__ == "__main__":
    main()
