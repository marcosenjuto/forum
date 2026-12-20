"""Filesystem layout shared by every pipeline stage."""
from __future__ import annotations

import os
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_ROOT = Path(os.environ.get("FORUM_DATA", REPO_ROOT / "forum-data"))

BUNDLE_PATH = DATA_ROOT / "hcdn_datos_abiertos_bundle.json"
RAW_CKAN_DIR = DATA_ROOT / "raw" / "hcdn" / "ckan"
MANIFEST_PATH = RAW_CKAN_DIR / "manifest.json"
PROFILE_PATH = RAW_CKAN_DIR / "PROFILE.md"
NORMALIZED_DIR = DATA_ROOT / "normalized"

# Stage `fotos`: bundle saved from the browser → raw JPEGs → WebP served as static assets of the Worker.
FOTOS_BUNDLE_PATH = DATA_ROOT / "hcdn_votaciones_fotos.json"
RAW_FOTOS_DIR = DATA_ROOT / "raw" / "hcdn" / "fotos"
FOTOS_OUT_DIR = Path(os.environ.get("FORUM_FOTOS_OUT", REPO_ROOT / "frontend" / "fotos"))

# Stage `videos`: session streams of the official YouTube channel (collected by `python -m pipeline.videos.collect`).
VIDEOS_BUNDLE_PATH = DATA_ROOT / "hcdn_youtube_sesiones.json"

# Stage `fichas`: official profiles of the deputies in office, saved from the browser (pipeline/fichas/collector.js).
FICHAS_BUNDLE_PATH = DATA_ROOT / "hcdn_diputados_fichas.json"
RAW_FICHAS_DIR = DATA_ROOT / "raw" / "hcdn" / "fichas"

# Stage `redes`: social media accounts from Wikidata (collected by `python -m pipeline.redes.collect`).
REDES_BUNDLE_PATH = DATA_ROOT / "wikidata_redes.json"
RAW_REDES_DIR = DATA_ROOT / "raw" / "wikidata" / "redes"
