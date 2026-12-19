"""Page layout: positioned characters → text lines in reading order.

The diaries are typeset in two columns (rosters in three or four, title pages in
one) and the content stream of most pages does not follow the reading order, so
nothing here trusts the stream beyond the inside of a single line:

1. `segments()` cuts the character sequence into runs that sit on one visual line
   of one column (a run ends at a line break, a backward jump or a wide gap).
2. `layout_page()` sets the running header apart, finds the column gutters from
   the horizontal coverage of those runs, splits the page into bands at
   full-width lines, and emits the lines of each band column by column.

Everything is a pure function of `(codepoint, x0, x1, top, bottom, weight, size)` tuples
in top-down page coordinates, so it can be tested on saved pages without a PDF.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, Sequence

Char = tuple[int, float, float, float, float, int, float]

SOFT_HYPHEN = "­"
RUN_GAP = 6.0            # a horizontal jump wider than this ends a run
GUTTER_MIN = 4.5         # narrowest whitespace accepted as a column gutter
BOLD_WEIGHT = 600
_HYPHEN_MARKS = frozenset((0x02, 0xFFFE, 0xAD))
_SPACES = frozenset((0x20, 0xA0, 0x2002, 0x2003, 0x2009))


@dataclass
class Segment:
    """Characters contiguous on one visual line of one column."""

    text: str
    x0: float
    x1: float
    top: float
    bottom: float
    bold: int          # leading characters set in bold
    all_bold: bool
    size: float        # font size of the first glyph


@dataclass(frozen=True)
class Line:
    """One printed line. `column` numbers the columns of a page in reading order;
    `cx0`/`cx1` are the bounds of that column, `bold` the count of leading bold
    characters and `size` the font size of its longest run."""

    text: str
    x0: float
    x1: float
    top: float
    bottom: float
    bold: int
    size: float
    column: int
    cx0: float
    cx1: float
    full_width: bool


def segments(chars: Iterable[Char]) -> list[Segment]:
    """Cut a character stream into single-line, single-column runs."""
    out: list[Segment] = []
    text: list[str] = []
    x0 = x1 = top = bottom = last_x0 = 0.0
    bold = 0
    all_bold = True
    size = 0.0
    open_run = False

    def close() -> None:
        nonlocal open_run
        if open_run:
            body = "".join(text).rstrip(" ")
            if body:
                out.append(Segment(body, x0, x1, top, bottom, min(bold, len(body)), all_bold, size))
        open_run = False

    for code, cx0, cx1, ctop, cbottom, weight, csize in chars:
        if code in (10, 13):
            close()
            continue
        if code in _SPACES:
            # A space that overlaps the previous glyph is a typesetting artefact
            # (it follows every fi/fl ligature), not a word boundary.
            if open_run and text and text[-1] != " " and cx0 >= x1 - 1.0:
                text.append(" ")
            continue
        if code < 32 and code not in _HYPHEN_MARKS:
            continue
        if 0xD800 <= code <= 0xDFFF or code > 0x10FFFF:
            code = 0xFFFD           # lone surrogate from a broken font map
        if open_run and (cx0 < last_x0 - 0.5 or cx0 - x1 > RUN_GAP
                         or ctop > bottom + 4.0 or cbottom < top - 4.0):
            close()
        glyph = SOFT_HYPHEN if code in _HYPHEN_MARKS else chr(code)
        is_bold = weight >= BOLD_WEIGHT
        if not open_run:
            open_run = True
            text = [glyph]
            x0, x1, top, bottom = cx0, cx1, ctop, cbottom
            bold = 1 if is_bold else 0
            all_bold = is_bold
            size = csize
        else:
            if is_bold and all_bold:
                bold = len(text) + 1
            elif not is_bold:
                all_bold = False
            text.append(glyph)
            x1 = max(x1, cx1)
            top = min(top, ctop)
            bottom = max(bottom, cbottom)
        last_x0 = cx0
    close()
    return out


_HEADER_WORDS = ("CÁMARA DE DIPUTADOS DE LA NACIÓN", "ASAMBLEA LEGISLATIVA", "Reunión ")
BIN = 0.5
BAND_JOIN = 5.0         # crossing rows closer than this belong to the same band
ROW_GAP = 8.0           # vertical whitespace that may separate two layouts on a page
WIDE_GUTTER = 15.0      # whitespace that is a gutter even in a block of a few rows
CROSSED_GUTTER_MIN = 7.0
MARKER_COLUMN = 22.0    # a column narrower than this is a run of hanging item markers


def _rows(segs: Sequence[Segment]) -> int:
    """Approximate number of distinct text rows in a block."""
    return len({round(s.bottom / 4) for s in segs})


def _coverage(segs: Sequence[Segment], lo: float, hi: float) -> list[int]:
    """How many segments cover each `BIN`-wide slice of [lo, hi]."""
    size = int((hi - lo) / BIN) + 2
    delta = [0] * (size + 1)
    for seg in segs:
        delta[int((seg.x0 - lo) / BIN)] += 1
        delta[int((seg.x1 - lo) / BIN) + 1] -= 1
    cover, running = [], 0
    for value in delta[:size]:
        running += value
        cover.append(running)
    return cover


def _gutters(segs: Sequence[Segment], level: int = 0) -> list[float]:
    """X positions of the gutters of a block crossed by at most `level` segments.

    With `level` 0 a gutter is whitespace at least `GUTTER_MIN` wide with text on
    both sides; in a block of a few rows, where word spaces can line up by chance,
    it must also be central with two rows on each side, or at least `WIDE_GUTTER`
    wide. With `level` > 0 (a few lines cross it) it must be `CROSSED_GUTTER_MIN`
    wide at its emptiest and have three rows entirely on each side.
    """
    if not segs:
        return []
    lo, hi = min(s.x0 for s in segs), max(s.x1 for s in segs)
    cover = _coverage(segs, lo, hi)
    short = _rows(segs) < 8
    found: list[float] = []
    start = None
    for index, value in enumerate([*cover, level + 1]):
        if value <= level:
            start = index if start is None else start
            continue
        if start is not None and (index - start) * BIN >= GUTTER_MIN:
            low = min(cover[start:index])
            deepest = [n for n in range(start, index) if cover[n] == low]
            x = lo + (deepest[len(deepest) // 2] + 0.5) * BIN
            width = len(deepest) * BIN
            sides = min(_rows([s for s in segs if s.x1 <= x + 1.0]), _rows([s for s in segs if s.x0 >= x - 1.0]))
            if level:
                accept = width >= CROSSED_GUTTER_MIN and sides >= 3
            elif short:
                accept = width >= WIDE_GUTTER or (sides >= 2 and abs(x - (lo + hi) / 2) <= 0.06 * (hi - lo))
            else:
                accept = sides >= 1
            if accept:
                found.append(x)
        start = None
    # A "column" that only holds hanging item markers ("13.", "IV.") belongs to the text at its right.
    kept: list[float] = []
    previous = float("-inf")
    for x in found:
        left = [s for s in segs if previous <= (s.x0 + s.x1) / 2 < x]
        if left and max(s.x1 for s in left) - min(s.x0 for s in left) < MARKER_COLUMN:
            continue
        kept.append(x)
        previous = x
    return kept


def _lines_of(segs: Sequence[Segment], column: int, cx0: float, cx1: float, full: bool) -> list[Line]:
    """Group the segments of one column into lines, top to bottom."""
    lines: list[list[Segment]] = []
    box: list[tuple[float, float]] = []
    for seg in sorted(segs, key=lambda s: (s.top, s.x0)):
        height = max(seg.bottom - seg.top, 0.5)
        if lines:
            ltop, lbottom = box[-1]
            overlap = min(seg.bottom, lbottom) - max(seg.top, ltop)
            if overlap > 0.5 * min(height, max(lbottom - ltop, 0.5)):
                lines[-1].append(seg)
                box[-1] = (min(ltop, seg.top), max(lbottom, seg.bottom))
                continue
        lines.append([seg])
        box.append((seg.top, seg.bottom))
    out = []
    for parts, (top, bottom) in zip(lines, box):
        parts.sort(key=lambda s: s.x0)
        text = parts[0].text
        bold = parts[0].bold
        leading_bold = parts[0].all_bold
        reach = parts[0].x1
        for seg in parts[1:]:
            joiner = " " if seg.x0 - reach > 1.5 else ""
            if leading_bold:
                bold = len(text) + len(joiner) + seg.bold
                leading_bold = seg.all_bold
            text += joiner + seg.text
            reach = max(reach, seg.x1)
        size = max(parts, key=lambda s: len(s.text)).size
        out.append(Line(text, round(parts[0].x0, 1), round(reach, 1), round(top, 1), round(bottom, 1),
                        bold, round(size, 1), column, round(cx0, 1), round(cx1, 1), full))
    return out


def _columns(segs: Sequence[Segment], cuts: Sequence[float], first_column: int) -> list[Line]:
    """Emit a block column by column, the columns being separated at `cuts`."""
    if not segs:
        return []
    bounds = [float("-inf"), *cuts, float("inf")]
    out: list[Line] = []
    column = first_column
    for left, right in zip(bounds, bounds[1:]):
        inside = [s for s in segs if left <= (s.x0 + s.x1) / 2 < right]
        if not inside:
            continue
        out += _lines_of(inside, column, min(s.x0 for s in inside), max(s.x1 for s in inside), not cuts)
        column += 1
    return out


def _stacked(segs: Sequence[Segment]) -> list[list[Segment]]:
    """Split a block at vertical whitespace into the layouts stacked on the page.

    Pieces separated by at least `ROW_GAP` are joined again while they keep a clean
    gutter together, so two columns that happen to pause at the same height stay
    one block (and are read left column first).
    """
    ordered = sorted(segs, key=lambda s: s.top)
    pieces: list[list[Segment]] = [[ordered[0]]]
    reach = ordered[0].bottom
    for seg in ordered[1:]:
        if seg.top - reach >= ROW_GAP:
            pieces.append([])
        pieces[-1].append(seg)
        reach = max(reach, seg.bottom)
    groups: list[list[Segment]] = []
    has_gutter: list[bool] = []
    for piece in pieces:
        clean = bool(_gutters(piece))
        if groups and clean and has_gutter[-1] and _gutters(groups[-1] + piece):
            groups[-1] = groups[-1] + piece
            continue
        groups.append(piece)
        has_gutter.append(clean)
    return groups


def _banded(segs: Sequence[Segment], first_column: int) -> list[Line]:
    """Lay out a block whose gutter is crossed by a few lines (titles, tables).

    The gutter crossed by the fewest segments gives the structure; runs of
    consecutive crossing rows are read as full-width bands and what lies between
    them column by column. Without such a gutter the block is a single column.
    """
    lo, hi = min(s.x0 for s in segs), max(s.x1 for s in segs)
    rows = _rows(segs)
    cuts: list[float] = []
    for level in sorted({value for value in _coverage(segs, lo, hi) if 0 < value <= 0.4 * rows}):
        cuts = _gutters(segs, level)
        if cuts:
            break
    if not cuts:
        return _columns(segs, (), first_column)
    gutter = min(cuts, key=lambda x: abs(x - (lo + hi) / 2))
    merged: list[list[float]] = []
    for top, bottom in sorted((s.top, s.bottom) for s in segs if s.x0 < gutter - 1.0 and s.x1 > gutter + 1.0):
        if merged and top <= merged[-1][1] + BAND_JOIN:
            merged[-1][1] = max(merged[-1][1], bottom)
        else:
            merged.append([top, bottom])
    edges = [float("-inf")]
    for top, bottom in merged:
        edges += [top, bottom]
    edges.append(float("inf"))
    out: list[Line] = []
    column = first_column
    for index in range(len(edges) - 1):
        start, end = edges[index], edges[index + 1]
        if index % 2:
            band = [s for s in segs if start - 0.5 <= (s.top + s.bottom) / 2 <= end + 0.5]
            lines = _columns(band, (), column)
        else:
            band = [s for s in segs if start + 0.5 < (s.top + s.bottom) / 2 < end - 0.5]
            lines = _columns(band, _gutters(band), column)
        if lines:
            out += lines
            column = out[-1].column + 1
    return out


def _block(segs: Sequence[Segment]) -> list[Line]:
    """Lay out a page body: clean gutters → columns; otherwise stacked layouts."""
    if not segs:
        return []
    cuts = _gutters(segs)
    if cuts:
        return _columns(segs, cuts, 0)
    out: list[Line] = []
    for group in _stacked(segs):
        column = out[-1].column + 1 if out else 0
        cuts = _gutters(group)
        out += _columns(group, cuts, column) if cuts else _banded(group, column)
    return out


def layout_page(chars: Iterable[Char], single_column: bool = False) -> tuple[str, list[Line]]:
    """Running header of a page and its lines in reading order.

    The running header (date, chamber, page number) is the top row when it carries
    the chamber name; it is returned apart so that it never lands inside a speech
    and does not hide the gutters. A page with clean gutters is read column by
    column; otherwise it is taken as layouts stacked one above the other (a roster
    over a summary, a title over two columns), each read in turn.

    `single_column` skips the gutter search: the provisional stenographic versions
    are typeset in one justified column whose wide word spaces would pass for gutters.
    """
    if single_column:
        segs = segments(chars)
        if not segs:
            return "", []
        first = min(s.top for s in segs)
        head = [s for s in segs if s.top < first + 6.0]
        number = " ".join(s.text for s in head)
        if number.isdigit() and len(head) < len(segs):     # the only running header is the page number
            return number, _columns([s for s in segs if s.top >= first + 6.0], (), 0)
        return "", _columns(segs, (), 0)
    segs = segments(chars)
    if not segs:
        return "", []
    first = min(s.top for s in segs)
    head = sorted((s for s in segs if s.top < first + 6.0), key=lambda s: s.x0)
    header = " ".join(s.text for s in head)
    squeezed = header.replace(" ", "")      # some years print the header without word spaces
    if any(word.replace(" ", "") in squeezed for word in _HEADER_WORDS) and len(head) < len(segs):
        segs = [s for s in segs if s.top >= first + 6.0]
    else:
        header = ""
    return header, _block(segs)
