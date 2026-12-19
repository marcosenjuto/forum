"""CSV reading with detected encoding/delimiter, and deterministic table writing."""
from __future__ import annotations

import csv
import io
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Mapping, Sequence

Row = dict[str, str]

_DELIMITERS = (",", ";", "\t", "|")
csv.field_size_limit(2**31 - 1)


@dataclass(frozen=True)
class RawTable:
    """A raw CSV decoded to text rows, with the detected dialect facts."""

    encoding: str
    delimiter: str
    newline: str
    columns: list[str]
    rows: list[Row]
    ragged_rows: int


def detect_encoding(raw: bytes) -> str:
    """Return `utf-8-sig`, `utf-8` or `cp1252` (the fallback for non-UTF-8 bytes)."""
    if raw.startswith(b"\xef\xbb\xbf"):
        return "utf-8-sig"
    try:
        raw.decode("utf-8")
    except UnicodeDecodeError:
        return "cp1252"
    return "utf-8"


def detect_delimiter(header_line: str) -> str:
    """Pick the candidate delimiter that occurs most often in the header line."""
    return max(_DELIMITERS, key=header_line.count)


def detect_newline(raw: bytes) -> str:
    """Describe the dominant line terminator as `CRLF` or `LF`."""
    return "CRLF" if raw.count(b"\r\n") * 2 > raw.count(b"\n") else "LF"


def read_raw_csv(path: Path) -> RawTable:
    """Read a CSV as stripped strings, detecting encoding and delimiter."""
    raw = path.read_bytes()
    encoding = detect_encoding(raw)
    text = raw.decode(encoding, errors="replace")
    delimiter = detect_delimiter(text.split("\n", 1)[0])
    reader = csv.reader(io.StringIO(text, newline=""), delimiter=delimiter)
    columns = [name.strip() for name in next(reader)]
    rows: list[Row] = []
    ragged = 0
    for record in reader:
        if not record:
            continue
        ragged += len(record) != len(columns)
        padded = record + [""] * (len(columns) - len(record))
        rows.append({col: padded[i].strip() for i, col in enumerate(columns)})
    return RawTable(encoding, delimiter, detect_newline(raw), columns, rows, ragged)


def _cell(value: object) -> object:
    """CSV text of a value: `None` → empty, booleans → true/false."""
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    return value


def write_csv(path: Path, columns: Sequence[str], rows: Iterable[Mapping[str, object]]) -> None:
    """Write rows as UTF-8, LF-terminated CSV with a fixed column order."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(columns)
        for row in rows:
            writer.writerow([_cell(row.get(col)) for col in columns])


def read_csv(path: Path) -> list[Row]:
    """Read a normalized (UTF-8, comma) CSV produced by `write_csv`."""
    with path.open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))
