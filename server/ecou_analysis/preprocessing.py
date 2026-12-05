"""Validate pointer events; resample geometry and time separately."""
import numpy as np


def validate_points(points, *, allow_gaps=False):
    if not isinstance(points, (list, tuple, np.ndarray)) or not 8 <= len(points) <= 5000:
        raise ValueError('Expected 8–5000 points')
    try:
        if isinstance(points[0], dict):
            points = [[p['x'], p['y'], p['t']] for p in points]
        a = np.asarray(points, dtype=float)
    except (TypeError, ValueError, KeyError) as exc:
        raise ValueError('Invalid point format') from exc
    if a.shape != (len(points), 3) or not np.isfinite(a).all():
        raise ValueError('Expected finite [x, y, t_ms]')
    if np.max(np.abs(a[:, :2])) > 1e6 or a[0, 2] < 0 or a[-1, 2] > 180000 or np.any(np.diff(a[:, 2]) < 0):
        raise ValueError('Coordinates or timestamps out of range')
    if not allow_gaps and np.any(large_gaps(np.diff(a[:, 2]))):
        raise ValueError('Trace contains a large sampling gap')
    return a.copy()


def large_gaps(intervals):
    positive = intervals[intervals > 0]
    # Acquisition policy in milliseconds: tolerate ordinary event jitter,
    # refuse to bridge a long interruption relative to this device's cadence.
    limit = max(250., 8 * np.median(positive)) if len(positive) else np.inf
    return intervals > limit


def resample_xy(xy, n=128):
    xy = np.asarray(xy, dtype=float)
    if xy.ndim != 2 or xy.shape[1] != 2 or len(xy) < 2 or n < 2 or not np.isfinite(xy).all():
        raise ValueError('Invalid polyline')
    arc = np.r_[0., np.cumsum(np.linalg.norm(np.diff(xy, axis=0), axis=1))]
    if not np.isfinite(arc[-1]) or arc[-1] <= 0:
        raise ValueError('Trace contains no usable movement')
    arc, indices = np.unique(arc, return_index=True)
    target = np.linspace(0, arc[-1], n)
    return np.column_stack([np.interp(target, arc, xy[indices, k]) for k in (0, 1)])


def prepare(points, n=128):
    raw = validate_points(points)
    return raw, resample_xy(raw[:, :2], n)


def scale_of(xy):
    return float(np.linalg.norm(np.ptp(xy, axis=0)))


def recorded_length(raw):
    """CSS pixels travelled along recorded segments, excluding sampling gaps."""
    steps = np.linalg.norm(np.diff(raw[:, :2], axis=0), axis=1)
    return float(steps[~large_gaps(np.diff(raw[:, 2]))].sum())


def time_resample(raw):
    """Use at most 60 Hz and never invent high-frequency samples for sparse traces."""
    t, reverse_indices = np.unique(raw[::-1, 2], return_index=True)
    xy = raw[len(raw)-1-reverse_indices, :2]
    if len(t) < 8 or t[-1] == t[0]:
        return None
    t = (t-t[0])/1000
    n = min(len(t), 1200, int(t[-1]*60)+1)
    if n < 8:
        return None
    grid = np.linspace(0, t[-1], n)
    xy = np.column_stack([np.interp(grid, t, xy[:, k]) for k in (0, 1)])
    return grid, xy
