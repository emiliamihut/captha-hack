"""Small numerical helpers. Undefined correlations are missing, not zero."""
import numpy as np


def correlation(a, b):
    a, b = np.asarray(a), np.asarray(b)
    if len(a) < 5 or len(a) != len(b) or np.std(a) < 1e-12 or np.std(b) < 1e-12:
        return None
    return float(np.clip(np.corrcoef(a, b)[0, 1], -1, 1))


def cv(values):
    values = np.asarray(values)
    mean = np.mean(values) if len(values) else 0
    return float(np.std(values)/abs(mean)) if abs(mean) > 1e-12 else None
