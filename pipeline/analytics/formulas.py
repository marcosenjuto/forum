"""The formulas of stage `analytics` as pure, vectorized numpy functions.

Vote codes used everywhere: 0 = AFIRMATIVO, 1 = NEGATIVO, 2 = ABSTENCION (the three
*cast* options), 3 = AUSENTE, 4 = PRESIDENTE, 5 = SIN_VOTAR. -1 = no row / no position.
"""
from __future__ import annotations

import numpy as np

VALORES = ("AFIRMATIVO", "NEGATIVO", "ABSTENCION", "AUSENTE", "PRESIDENTE", "SIN_VOTAR")
A, N, ABST, AUSENTE, PRESIDENTE, SIN_VOTAR = range(6)
CAST = 3                               # codes below this are cast votes
MIN_BLOC_VOTERS = 3                    # voting members a bloc needs for loyalty to be evaluated
MIN_COMPARABLES = 10                   # shared votes a pair needs to be published
MIN_CAST_FOR_COORDS = 20               # cast votes a person needs to enter the yearly map
NEAR_UNANIMOUS = 0.10                  # chamber votes whose losing side is below this share are "near unanimous"


def _ratio(numerator: np.ndarray, denominator: np.ndarray) -> np.ndarray:
    """Element-wise division that yields NaN where the denominator is 0."""
    numerator = np.asarray(numerator, dtype=float)
    denominator = np.asarray(denominator, dtype=float)
    return np.divide(numerator, denominator, out=np.full(numerator.shape, np.nan), where=denominator > 0)


def rice(afirmativos: np.ndarray, negativos: np.ndarray) -> np.ndarray:
    """Rice index |A − N| / (A + N); NaN when nobody voted yes or no."""
    a, n = np.asarray(afirmativos, dtype=float), np.asarray(negativos, dtype=float)
    return _ratio(np.abs(a - n), a + n)


def agreement_index(afirmativos: np.ndarray, negativos: np.ndarray, abstenciones: np.ndarray) -> np.ndarray:
    """Three-option agreement index (Hix, Noury & Roland): (max − ½·(total − max)) / total.

    1 when everyone chose the same option, 0 when the three options tie. NaN with no cast vote.
    """
    counts = np.stack([np.asarray(x, dtype=float) for x in (afirmativos, negativos, abstenciones)])
    top, total = counts.max(axis=0), counts.sum(axis=0)
    return _ratio(top - 0.5 * (total - top), total)


def majority_position(afirmativos: np.ndarray, negativos: np.ndarray, abstenciones: np.ndarray) -> np.ndarray:
    """Option (0/1/2) chosen by a strict majority (> 50 %) of the cast votes, else -1."""
    counts = np.stack([np.asarray(x) for x in (afirmativos, negativos, abstenciones)])
    top = counts.argmax(axis=0)
    strict = 2 * counts.max(axis=0) > counts.sum(axis=0)
    return np.where(strict, top, -1)


def near_unanimous(afirmativos: np.ndarray, negativos: np.ndarray) -> np.ndarray:
    """True where the losing side of a chamber vote is under `NEAR_UNANIMOUS` of A + N (or A + N = 0)."""
    a, n = np.asarray(afirmativos, dtype=float), np.asarray(negativos, dtype=float)
    share = _ratio(np.minimum(a, n), a + n)
    return np.isnan(share) | (share < NEAR_UNANIMOUS)


def pair_agreement(codes: np.ndarray, options: int = CAST) -> tuple[np.ndarray, np.ndarray]:
    """Pairwise `(comparables, coincidencias)` between the rows of an items × votes code matrix.

    A vote is comparable for a pair when both rows hold a code in `0..options-1`; it is a
    coincidence when the two codes are equal. Both matrices are symmetric integers.
    """
    codes = np.asarray(codes)
    cast = ((codes >= 0) & (codes < options)).astype(np.float32)
    comparables = cast @ cast.T
    coincidencias = np.zeros_like(comparables)
    for option in range(options):
        chosen = (codes == option).astype(np.float32)
        coincidencias += chosen @ chosen.T
    return np.rint(comparables).astype(np.int64), np.rint(coincidencias).astype(np.int64)


def embed(codes: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """2-D principal-component scores of an items × votes code matrix, and the variance shares.

    Values: A = +1, N = −1, abstention = 0. Each vote (column) is centred on the mean of
    the people who cast a vote; missing entries (absent, chair, no row) are imputed with
    that mean, i.e. 0 after centring. Constant columns are dropped. Scores are U·S/√votes
    (root-mean-square distance per vote), so scales are comparable across years. Signs
    are arbitrary here; `orient` fixes them.
    """
    codes = np.asarray(codes)
    cast = (codes >= 0) & (codes < CAST)
    values = np.where(codes == A, 1.0, np.where(codes == N, -1.0, 0.0))
    n_cast = cast.sum(axis=0)
    means = np.divide((values * cast).sum(axis=0), n_cast, out=np.zeros(codes.shape[1]), where=n_cast > 0)
    centred = (values - means) * cast
    centred = centred[:, np.abs(centred).sum(axis=0) > 1e-12]
    if centred.shape[1] < 2 or centred.shape[0] < 3:
        return np.full((codes.shape[0], 2), np.nan), np.full(2, np.nan)
    u, s, _ = np.linalg.svd(centred, full_matrices=False)
    scores = u[:, :2] * s[:2] / np.sqrt(centred.shape[1])
    return scores, (s[:2] ** 2) / (s ** 2).sum()


def orient(scores: np.ndarray, anchors: tuple[np.ndarray | None, np.ndarray | None]) -> np.ndarray:
    """Flip each axis so the centroid of its anchor group (boolean mask) is positive.

    Without an anchor the axis is flipped so that the first row is non-negative.
    """
    out = np.array(scores, dtype=float)
    for axis, mask in enumerate(anchors):
        reference = out[mask, axis].mean() if mask is not None and mask.any() else out[0, axis]
        if reference < 0:
            out[:, axis] = -out[:, axis]
    return out
