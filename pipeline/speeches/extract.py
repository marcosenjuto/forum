"""PDF → laid-out pages, cached per file content hash.

`load_document(path)` returns the pages of a diary as lists of `Line` in reading
order. The expensive part (reading every character box through pdfium) is cached
in `forum-data/cache/speeches/<sha256>.json.gz`, so a second run only parses.
"""
from __future__ import annotations

import ctypes
import gzip
import hashlib
import json
import re
from dataclasses import astuple, dataclass
from pathlib import Path
from typing import Iterator

from pipeline import paths
from pipeline.speeches.layout import Char, Line, layout_page

CACHE_DIR = paths.DATA_ROOT / "cache" / "speeches"
PDF_DIR = paths.DATA_ROOT / "pdf"
LAYOUT_VERSION = 3      # bump when `layout.py` changes what it emits


@dataclass(frozen=True)
class Page:
    """A laid-out page: 1-based number, size, running header and body lines."""

    number: int
    width: float
    height: float
    header: str
    lines: list[Line]


@dataclass(frozen=True)
class Document:
    """A whole diary: file hash, plain text of the cover page and the pages."""

    sha256: str
    cover: str
    pages: list[Page]


def file_sha256(path: Path) -> str:
    """Hex SHA-256 of a file, read in chunks."""
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def page_chars(textpage: object, height: float) -> Iterator[Char]:
    """Yield `(codepoint, x0, x1, top, bottom, weight, size)` for every character of a page.

    `size` is the rendered font size (nominal size × text matrix scale): the
    diaries set speeches, quoted documents and running headers in different sizes.
    """
    import pypdfium2.raw as raw_api

    raw = textpage.raw
    left, right, bottom, top = (ctypes.c_double() for _ in range(4))
    refs = tuple(ctypes.byref(value) for value in (left, right, bottom, top))
    box, code_of, weight_of = raw_api.FPDFText_GetCharBox, raw_api.FPDFText_GetUnicode, raw_api.FPDFText_GetFontWeight
    size_of, matrix_of = raw_api.FPDFText_GetFontSize, raw_api.FPDFText_GetMatrix
    matrix = raw_api.FS_MATRIX()
    matrix_ref = ctypes.byref(matrix)
    for index in range(textpage.count_chars()):
        code = code_of(raw, index)
        if code in (10, 13):
            yield code, 0.0, 0.0, 0.0, 0.0, 0, 0.0
            continue
        box(raw, index, *refs)
        if code == 32:
            yield code, left.value, right.value, height - top.value, height - bottom.value, 0, 0.0
            continue
        matrix_of(raw, index, matrix_ref)
        size = size_of(raw, index) * (matrix.b * matrix.b + matrix.d * matrix.d) ** 0.5
        yield code, left.value, right.value, height - top.value, height - bottom.value, weight_of(raw, index), size


def is_provisional(cover: str) -> bool:
    """True for a "versión taquigráfica provisoria": one column, published before the diary."""
    return bool(_PROVISIONAL.search(cover))


_PROVISIONAL = re.compile(r"VERSI[ÓO]N\s+TAQUIGR[ÁA]FICA\s+PROVISORIA", re.I)


def extract(path: Path, sha256: str) -> Document:
    """Read a PDF with pdfium and lay out every page."""
    import pypdfium2 as pdfium

    pdf = pdfium.PdfDocument(str(path))
    pages: list[Page] = []
    cover = ""
    single_column = False
    try:
        for index in range(len(pdf)):
            page = pdf[index]
            width, height = page.get_size()
            textpage = page.get_textpage()
            try:
                if index == 0:
                    cover = textpage.get_text_range()
                    single_column = is_provisional(cover)
                header, lines = layout_page(page_chars(textpage, height), single_column)
            finally:
                textpage.close()
                page.close()
            pages.append(Page(index + 1, round(width, 1), round(height, 1), header, lines))
    finally:
        pdf.close()
    return Document(sha256, cover, pages)


def _cache_path(sha256: str) -> Path:
    return CACHE_DIR / f"{sha256}.v{LAYOUT_VERSION}.json.gz"


def save_cache(document: Document) -> None:
    """Write the laid-out pages of a document (atomically) to the cache, replacing older layout versions."""
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    payload = {"sha256": document.sha256, "cover": document.cover,
               "pages": [[p.number, p.width, p.height, p.header, [astuple(line) for line in p.lines]]
                         for p in document.pages]}
    target = _cache_path(document.sha256)
    partial = target.with_suffix(".tmp")
    with gzip.open(partial, "wt", encoding="utf-8", compresslevel=5) as handle:
        json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"))
    partial.replace(target)
    for stale in CACHE_DIR.glob(f"{document.sha256}.v*.json.gz"):
        if stale != target:
            stale.unlink()


def load_cache(sha256: str) -> Document | None:
    """Return the cached layout of a file, or None when it was never extracted."""
    target = _cache_path(sha256)
    if not target.exists():
        return None
    with gzip.open(target, "rt", encoding="utf-8") as handle:
        payload = json.load(handle)
    pages = [Page(number, width, height, header, [Line(*line) for line in lines])
             for number, width, height, header, lines in payload["pages"]]
    return Document(payload["sha256"], payload["cover"], pages)


def load_document(path: Path) -> tuple[Document, bool]:
    """Laid-out pages of a PDF and whether they came from the cache."""
    sha256 = file_sha256(path)
    cached = load_cache(sha256)
    if cached is not None:
        return cached, True
    document = extract(path, sha256)
    save_cache(document)
    return document, False
