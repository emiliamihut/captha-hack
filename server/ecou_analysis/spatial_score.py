"""Spatial comparisons on measured segments, independent of drawing speed."""
import numpy as np
from .preprocessing import large_gaps, resample_xy, scale_of, validate_points
from .templates import ideal_shape


def observed_outline(points, n=128):
    raw = validate_points(points, allow_gaps=True)
    segments = np.diff(raw[:, :2], axis=0)
    lengths = np.linalg.norm(segments, axis=1)
    usable = (lengths > 0) & ~large_gaps(np.diff(raw[:, 2]))
    if not usable.any():
        return None
    lengths = lengths[usable]
    edges = np.r_[0., np.cumsum(lengths)]
    position = np.linspace(0, edges[-1], n)
    index = np.minimum(np.searchsorted(edges[1:], position, side='right'), len(lengths)-1)
    fraction = (position - edges[index]) / lengths[index]
    return raw[:-1,:2][usable][index] + fraction[:,None]*segments[usable][index]


def rms_radius(xy):
    return float(np.sqrt(np.mean(np.sum((xy - xy.mean(axis=0))**2, axis=1))))


def speed_variability(first, second):
    """Relative RMS difference in speed over 32 equal time bins, on shared coverage."""
    profiles = []
    for points in (first,second):
        raw = validate_points(points, allow_gaps=True)
        t, last = np.unique(raw[:,2][::-1], return_index=True)
        if len(t) < 2: return None
        xy = raw[len(raw)-1-last,:2]
        dt = np.diff(t)
        valid = ~large_gaps(dt)
        speed = 1000*np.linalg.norm(np.diff(xy,axis=0),axis=1)/dt
        edges = np.linspace(t[0],t[-1],33)
        overlap = np.maximum(0,np.minimum(edges[1:,None],t[1:])-np.maximum(edges[:-1,None],t[:-1]))
        coverage = overlap[:,valid].sum(axis=1)
        profile = (overlap[:,valid] @ speed[valid])/np.diff(edges)
        profile[~np.isclose(coverage,np.diff(edges))] = np.nan
        profiles.append(profile)
    a,b = profiles
    valid = np.isfinite(a) & np.isfinite(b)
    total = np.linalg.norm(a[valid])+np.linalg.norm(b[valid])
    return float(100*np.linalg.norm(a[valid]-b[valid])/total) if total else None


def spatial_summary(a, b, *, reference_radius=None):
    # The memory comparison uses the first drawing as the fixed reference.
    # The ideal comparison retains its symmetric radius. Coordinates are unchanged.
    radius = (rms_radius(a) + rms_radius(b))/2 if reference_radius is None else float(reference_radius)
    if radius <= 0:
        raise ValueError("Degenerate spatial reference")
    errors = np.linalg.norm(a-b, axis=1)
    rmse = float(np.sqrt(np.mean(errors**2)))
    return {'rmse_px': rmse, 'mean_px': float(errors.mean()), 'max_px': float(errors.max()),
            'p90_px': float(np.percentile(errors,90)), 'radius_px': radius,
            'relative_rmse': rmse/radius, 'diagonal_nrmse': rmse/((scale_of(a)+scale_of(b))/2),
            'score': 100/(1+rmse/radius), 'end_px': float(errors[-1])}


def memory_summary(a, b):
    """Absolute comparison; start-relative comparison is diagnostic only."""
    radius = rms_radius(a)
    raw = spatial_summary(a, b, reference_radius=radius)
    start = spatial_summary(a-a[0], b-b[0], reference_radius=radius)
    return {**raw, "start_offset_px": float(np.linalg.norm(a[0]-b[0])),
            "start_relative_rmse_px": start["rmse_px"],
            "start_relative_score": start["score"]}


def ideal_comparison(xy, shape):
    if xy is None or shape not in ('circle','heart','star'):
        return None
    # The prompt specifies an upright shape but neither a size nor a starting
    # vertex. Match the diagonal once; search only start phase and direction.
    unit = ideal_shape(shape, len(xy))
    vertices = unit[:-1] * (scale_of(xy)/scale_of(unit))
    indices = np.arange(len(xy))
    best_cost = np.inf
    for direction in (1,-1):
        loops = vertices[(np.arange(len(vertices))[:,None] + direction*indices) % len(vertices)]
        loops = np.stack([
            resample_xy(loop, len(xy)) for loop in loops
        ])
        scales = scale_of(xy) / np.array([
            scale_of(loop) for loop in loops
        ])
        loops = xy[0] + (loops - loops[:, :1]) * scales[:, None, None]
        costs = np.sum((loops-xy)**2, axis=(1,2))
        best = np.argmin(costs)
        if costs[best] < best_cost:
            best_cost = costs[best]
            outline = loops[best]
    return {**spatial_summary(xy,outline), 'points':outline.tolist(),
            'closure_px':float(np.linalg.norm(xy[-1]-xy[0]))}
