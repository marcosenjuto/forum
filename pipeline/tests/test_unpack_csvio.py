import base64
import hashlib
import json
from pathlib import Path

from pipeline.csvio import read_csv, read_raw_csv, write_csv
from pipeline.unpack import load_manifest, unpack

FILES = {
    "comma_utf8.csv": "ID,NOMBRE\n1,Agüero\n".encode("utf-8"),
    "semicolon_crlf.csv": "PERIODO;FECHA\r\n140;2022-03-10 00:00:00.000\r\n".encode("utf-8"),
    "bom.csv": b"\xef\xbb\xbfacta_id,titulo\n1,\"a, b\"\n",
    "latin1.csv": "ID,NOMBRE\n1,Agüero\n".encode("cp1252"),
}


def _bundle(tmp_path: Path) -> Path:
    bundle = {
        "source": "test", "fetched": "2026-01-01T00:00:00Z",
        "meta": {name: {"dataset": "d", "name": name, "bytes": len(raw), "last_modified": "2026-01-01T00:00:00", "url": "u"}
                 for name, raw in FILES.items()},
        "files_base64": {name: base64.b64encode(raw).decode() for name, raw in FILES.items()},
    }
    path = tmp_path / "bundle.json"
    path.write_text(json.dumps(bundle), encoding="utf-8")
    return path


def test_unpack_is_byte_exact_with_sha256_manifest(tmp_path: Path) -> None:
    out = tmp_path / "raw"
    unpack(_bundle(tmp_path), out)
    manifest = load_manifest(out)
    assert set(manifest) == set(FILES)
    for name, raw in FILES.items():
        assert (out / name).read_bytes() == raw
        assert manifest[name]["sha256"] == hashlib.sha256(raw).hexdigest()
        assert manifest[name]["bytes"] == manifest[name]["bytes_declared"] == len(raw)


def test_unpack_is_idempotent(tmp_path: Path) -> None:
    out = tmp_path / "raw"
    bundle = _bundle(tmp_path)
    unpack(bundle, out)
    before = {p.name: (p.read_bytes(), p.stat().st_mtime_ns) for p in out.iterdir()}
    unpack(bundle, out)
    assert {p.name: (p.read_bytes(), p.stat().st_mtime_ns) for p in out.iterdir()} == before


def test_dialect_detection(tmp_path: Path) -> None:
    out = tmp_path / "raw"
    unpack(_bundle(tmp_path), out)
    detected = {name: read_raw_csv(out / name) for name in FILES}
    assert [(t.encoding, t.delimiter, t.newline) for t in detected.values()] == [
        ("utf-8", ",", "LF"), ("utf-8", ";", "CRLF"), ("utf-8-sig", ",", "LF"), ("cp1252", ",", "LF")]
    assert detected["bom.csv"].columns == ["acta_id", "titulo"]
    assert detected["bom.csv"].rows == [{"acta_id": "1", "titulo": "a, b"}]
    assert detected["latin1.csv"].rows[0]["NOMBRE"] == "Agüero"


def test_write_csv_round_trip(tmp_path: Path) -> None:
    path = tmp_path / "t.csv"
    write_csv(path, ["a", "b", "c"], [{"a": 1, "b": None, "c": True}, {"a": "x,y", "b": "ñ", "c": False}])
    assert path.read_bytes() == "a,b,c\n1,,true\n\"x,y\",ñ,false\n".encode("utf-8")
    assert read_csv(path)[1] == {"a": "x,y", "b": "ñ", "c": "false"}
