"""Table specifications and writers (CSV always, Parquet when pyarrow is installed)."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime
from pathlib import Path
from typing import Callable, Mapping, Sequence

from pipeline.csvio import write_csv

try:
    import pyarrow as pa
    import pyarrow.parquet as pq
except ImportError:  # Parquet is optional; CSV is the contract.
    pa = pq = None


@dataclass(frozen=True)
class TableSpec:
    """Name, column order and non-string column types (`int`, `date`, `datetime`, `bool`, `float`)."""

    name: str
    columns: Sequence[str]
    types: Mapping[str, str] = field(default_factory=dict)
    parquet: bool = True


_CONVERTERS: dict[str, Callable[[object], object]] = {
    "str": str,
    "int": lambda v: int(str(v)),
    "float": lambda v: float(str(v)),
    "bool": bool,
    "date": lambda v: date.fromisoformat(str(v)),
    "datetime": lambda v: datetime.fromisoformat(str(v)),
}


def _arrow_type(kind: str) -> "pa.DataType":
    return {"str": pa.string(), "int": pa.int64(), "float": pa.float64(), "bool": pa.bool_(),
            "date": pa.date32(), "datetime": pa.timestamp("s")}[kind]


def _typed_column(rows: Sequence[Mapping[str, object]], column: str, kind: str) -> "pa.Array":
    convert = _CONVERTERS[kind]
    values = [None if row.get(column) in (None, "") else convert(row[column]) for row in rows]
    return pa.array(values, type=_arrow_type(kind))


def write_parquet(path: Path, spec: TableSpec, rows: Sequence[Mapping[str, object]]) -> None:
    """Write the table with real column types; empty strings become nulls."""
    arrays = [_typed_column(rows, column, spec.types.get(column, "str")) for column in spec.columns]
    pq.write_table(pa.Table.from_arrays(arrays, names=list(spec.columns)), path, compression="zstd")


def write_table(directory: Path, spec: TableSpec, rows: Sequence[Mapping[str, object]]) -> int:
    """Write `<name>.csv` (and `<name>.parquet` when possible); return the row count."""
    write_csv(directory / f"{spec.name}.csv", spec.columns, rows)
    if spec.parquet and pa is not None:
        write_parquet(directory / f"{spec.name}.parquet", spec, rows)
    return len(rows)
