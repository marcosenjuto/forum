"""Audit trail of the normalization: applied fixes and unresolved issues."""
from __future__ import annotations

from dataclasses import dataclass, field

FIX_COLUMNS = ["tabla", "clave", "regla", "campo", "valor_original", "valor_nuevo", "detalle"]
ISSUE_COLUMNS = ["tabla", "clave", "regla", "detalle"]


@dataclass
class Audit:
    """Collects every change made to source values and every violation left as is."""

    fixes: list[dict[str, str]] = field(default_factory=list)
    issues: list[dict[str, str]] = field(default_factory=list)

    def fix(self, tabla: str, clave: str, regla: str, campo: str, original: str, nuevo: str, detalle: str = "") -> None:
        """Record a value that was changed (or a row dropped) by an unambiguous rule."""
        self.fixes.append(dict(zip(FIX_COLUMNS, (tabla, clave, regla, campo, original, nuevo, detalle))))

    def issue(self, tabla: str, clave: str, regla: str, detalle: str = "") -> None:
        """Record a data-quality violation that is reported but not modified."""
        self.issues.append(dict(zip(ISSUE_COLUMNS, (tabla, clave, regla, detalle))))

    def sorted_fixes(self) -> list[dict[str, str]]:
        return sorted(self.fixes, key=lambda row: tuple(row[c] for c in FIX_COLUMNS))

    def sorted_issues(self) -> list[dict[str, str]]:
        return sorted(self.issues, key=lambda row: tuple(row[c] for c in ISSUE_COLUMNS))
