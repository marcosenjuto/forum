"""Command line entrypoint: `python -m pipeline run core` (or a single stage)."""
from __future__ import annotations

import argparse
import sys
from typing import Callable, Sequence

from pipeline import paths
from pipeline.core.run import normalize_core
from pipeline.profile import write_profile
from pipeline.unpack import unpack


def _unpack() -> None:
    manifest = unpack()
    print(f"unpack: {len(manifest['files'])} files → {paths.RAW_CKAN_DIR}")


def _profile() -> None:
    print(f"profile: {write_profile()}")


def _normalize() -> None:
    counts = normalize_core()
    print(f"normalize_core → {paths.NORMALIZED_DIR}")
    for name, rows in counts.items():
        print(f"  {name:<26}{rows:>8}")


STAGES: dict[str, Callable[[], None]] = {"unpack": _unpack, "profile": _profile, "normalize_core": _normalize}
PIPELINES: dict[str, tuple[str, ...]] = {"core": ("unpack", "profile", "normalize_core")}
STAGE_OPTIONS: list[str] = []      # arguments after the stage name, for stages that take options


def _speeches() -> None:
    from pipeline.speeches.cli import main as speeches_main

    speeches_main(STAGE_OPTIONS)


STAGES["speeches"] = _speeches


def _votes() -> None:
    from pipeline.votes.run import run_votes

    print(f"votes -> {paths.NORMALIZED_DIR} (report: _votes_report.md)")
    for name, rows in run_votes().items():
        print(f"  {name:<26}{rows:>8}")


def _analytics() -> None:
    from pipeline.analytics.run import run_analytics

    print(f"analytics -> {paths.NORMALIZED_DIR} (report: _analytics_report.md)")
    for name, rows in run_analytics().items():
        print(f"  {name:<26}{rows:>8}")


def _speeches_join() -> None:
    from pipeline.analytics.join_speeches import join_speeches

    filled = join_speeches()
    print("speeches_join: skipped (needs intervenciones.csv and the analytics tables)" if filled is None
          else f"speeches_join: {filled}")


def _caveats() -> None:
    from pipeline.analytics.caveats import write_caveats

    path = write_caveats()
    print("caveats: skipped (needs the votes and analytics tables)" if path is None else f"caveats -> {path}")


def _videos() -> None:
    """hcdn_youtube_sesiones.json (python -m pipeline.videos.collect) -> session videos and the second of each vote."""
    from pipeline.videos.run import run_videos

    if not paths.VIDEOS_BUNDLE_PATH.exists():
        print(f"videos: skipped (no {paths.VIDEOS_BUNDLE_PATH.name}; collect it with `python -m pipeline.videos.collect`)")
        return
    print(f"videos -> {paths.NORMALIZED_DIR} (report: _videos_report.md)")
    for name, rows in run_videos().items():
        print(f"  {name:<26}{rows:>8}")


def _fichas() -> None:
    """hcdn_diputados_fichas.json (saved from the browser) -> occupation, e-mail and committees of the deputies in office."""
    from pipeline.fichas.run import run_fichas

    if not paths.FICHAS_BUNDLE_PATH.exists():
        print(f"fichas: skipped (no {paths.FICHAS_BUNDLE_PATH.name}; collect it with pipeline/fichas/collector.js)")
        return
    print(f"fichas -> {paths.NORMALIZED_DIR} (report: _fichas_report.md)")
    for name, rows in run_fichas().items():
        print(f"  {name:<26}{rows:>8}")


def _redes() -> None:
    """wikidata_redes.json (python -m pipeline.redes.collect) -> social media accounts of the deputies in office."""
    from pipeline.redes.run import run_redes

    if not paths.REDES_BUNDLE_PATH.exists():
        print(f"redes: skipped (no {paths.REDES_BUNDLE_PATH.name}; collect it with `python -m pipeline.redes.collect`)")
        return
    if not (paths.NORMALIZED_DIR / "persona_fichas.csv").exists():
        print("redes: skipped (needs persona_fichas.csv from stage fichas)")
        return
    print(f"redes -> {paths.NORMALIZED_DIR} (report: _redes_report.md)")
    for name, rows in run_redes().items():
        print(f"  {name:<26}{rows:>8}")


STAGES.update({"votes": _votes, "fichas": _fichas, "redes": _redes, "videos": _videos, "analytics": _analytics, "speeches_join": _speeches_join, "caveats": _caveats})
PIPELINES["all"] = (*PIPELINES["core"], "votes", "fichas", "redes", "videos", "analytics", "speeches_join", "caveats")


def _sqlite() -> None:
    """normalized/*.csv -> build/forum.db + build/forum_text.db (what the API serves)."""
    from pipeline.sqlite_build import build

    build()


STAGES["sqlite"] = _sqlite


def _fotos() -> None:
    """hcdn_votaciones_fotos.json (saved from the browser) -> one WebP per persona for the frontend."""
    from pipeline.fotos.run import run_fotos

    if not paths.FOTOS_BUNDLE_PATH.exists():
        print(f"fotos: skipped (no {paths.FOTOS_BUNDLE_PATH.name}; collect it with pipeline/fotos/collector.js)")
        return
    print(f"fotos -> {paths.FOTOS_OUT_DIR} (report: _fotos_report.md)")
    for name, value in run_fotos().items():
        print(f"  {name:<26}{value:>8}")


STAGES["fotos"] = _fotos


def main(argv: Sequence[str] | None = None) -> None:
    for stream in (sys.stdout, sys.stderr):          # Windows consoles default to cp1252; the stages print accents and arrows
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(prog="python -m pipeline", description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    run = commands.add_parser("run", help="run a whole pipeline")
    run.add_argument("pipeline", choices=sorted(PIPELINES))
    stage = commands.add_parser("stage", help="run a single stage")
    stage.add_argument("stage", choices=sorted(STAGES))
    args, extra = parser.parse_known_args(argv)
    if extra and not (args.command == "stage" and args.stage == "speeches"):
        parser.error(f"unrecognized arguments: {' '.join(extra)}")
    STAGE_OPTIONS[:] = extra
    for name in PIPELINES[args.pipeline] if args.command == "run" else (args.stage,):
        STAGES[name]()


if __name__ == "__main__":
    main()
