"""Builds the SQLite databases served by the API (Cloudflare D1) from forum-data/normalized.

    python -m pipeline stage sqlite            # forum-data/build/forum.db + forum_text.db
    python -m pipeline.sqlite_build --dump     # also writes D1-importable .sql dumps
"""
from pipeline.sqlite_build.build import BuildResult, build

__all__ = ["BuildResult", "build"]
