"""Distance from the observed pointer to a constant arc-speed shape model."""
import numpy as np
from .preprocessing import large_gaps, recorded_length, validate_points, scale_of
from .templates import ideal_shape


def fit_timed_template(shape, progress, observed):
    """Anchor a closed template at pointer-down. Fit orientation, scale and phase."""
    template = ideal_shape(shape, 129)[:-1]
    z = template[:, 0] + 1j * template[:, 1]
    target = observed[:, 0] + 1j * observed[:, 1]
    index = np.arange(len(z))
    best = None
    best_error = np.inf
    for direction in (1, -1):
        for start in index:
            loop = z[(start + direction*index) % len(z)] - z[start]
            basis = np.interp(progress, np.linspace(0, 1, 129), np.r_[loop, 0j])
            norm = np.vdot(basis, basis).real
            if norm <= 0: continue
            transform = np.vdot(basis, target) / norm
            error = np.sum(abs(transform*basis-target)**2)
            if error < best_error:
                best_error = error
                best = np.r_[loop, 0j]*transform
    if best is None: return None
    return np.column_stack((best.real, best.imag))


def timed_score(points, shape, prediction):
    if shape not in ('circle', 'heart', 'star'): return None
    raw = validate_points(points, allow_gaps=True)
    times, last = np.unique(raw[::-1, 2], return_index=True)
    if len(times) < 3: return None
    observed = raw[len(raw)-1-last, :2]
    elapsed = times-times[0]
    progress = elapsed/elapsed[-1]
    length = recorded_length(raw)
    if length <= 0: return None
    if prediction:
        outline = np.asarray(prediction['points'])
    else:
        outline = fit_timed_template(shape, progress, observed-raw[0,:2])
        if outline is None: return None
        outline += raw[0,:2]
    ticks = np.linspace(0, 1, len(outline))
    reference = np.column_stack([np.interp(progress, ticks, axis) for axis in outline.T])
    errors = np.linalg.norm(observed-reference, axis=1)
    intervals = np.diff(times)
    weights = np.where(large_gaps(intervals), 0., intervals)
    if weights.sum() == 0: return None
    rmse = np.sqrt(np.average((errors[1:]**2 + errors[:-1]**2)/2, weights=weights))
    checkpoints = np.unique([np.argmin(abs(progress-f)) for f in (.25,.5,.75,1.)])
    return {'diagonal_nrmse': float(rmse/scale_of(raw[:,:2])), 'rmse_px': float(rmse),
            'length_px': length, 'rmse_fraction_of_length': float(rmse/length),
            'fit': 'prefix' if prediction else 'whole',
            'checkpoints': [{'ms': float(elapsed[i]), 'error_px': float(errors[i])} for i in checkpoints]}
