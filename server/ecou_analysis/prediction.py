"""Fit the requested outline using only the start of the recorded gesture."""
import numpy as np
from .preprocessing import resample_xy
from .templates import ideal_shape


def prefix_outline(raw_xy, shape):
    if shape not in ('circle', 'heart', 'star'):
        return None
    moving = np.r_[True, np.any(np.diff(raw_xy, axis=0) != 0, axis=1)]
    xy = raw_xy[moving]
    split = min(48, max(4, len(xy) // 4))
    if len(xy) <= split:
        return None
    start = xy[0]
    prefix = resample_xy(xy[:split], 24) - start
    # A straight start has no identifiable radius or corner orientation.
    singular = np.linalg.svd(prefix, compute_uv=False)
    if singular[1] <= .01 * singular[0]:
        return None
    if shape == 'circle':
        # Constrain the circumference to pass through the first position.
        center = np.linalg.lstsq(2*prefix, np.sum(prefix**2, axis=1), rcond=None)[0]
        angle = np.linspace(0, 2*np.pi, 129)
        radial = prefix - center
        if np.sum(radial[:-1,0]*radial[1:,1] - radial[:-1,1]*radial[1:,0]) < 0:
            angle = -angle
        offset = complex(*center) * (1 - np.exp(1j*angle))
    else:
        offset = template_continuation(prefix, shape)
    predicted = start + np.column_stack((offset.real, offset.imag))
    # Distance from the held-out line to the nearest point on any outline segment.
    remainder = resample_xy(xy[split-1:], 128)
    segments = np.diff(predicted, axis=0)
    delta = remainder[:, None] - predicted[:-1]
    lengths_sq = np.sum(segments**2, axis=1)
    fraction = np.sum(delta*segments, axis=2) / np.maximum(lengths_sq, 1e-20)
    residual = delta - np.clip(fraction, 0, 1)[:, :, None]*segments
    deviation = np.linalg.norm(residual, axis=2).min(axis=1).mean()
    return {'points': predicted.tolist(), 'prefix_points': split, 'mean_distance_px': float(deviation)}


def template_continuation(prefix, shape):
    # Complex multiplication fits a uniform scale and a rotation around the start.
    target = prefix[:, 0] + 1j*prefix[:, 1]
    vertices = ideal_shape(shape, 129)[:-1]
    template = vertices[:, 0] + 1j*vertices[:, 1]
    starts = np.arange(len(template))[:, None]
    best_error = np.inf
    for direction in (1, -1):
        loops = template[(starts + direction*np.arange(129)) % len(template)]
        loops = loops - loops[:, :1]
        for span in range(3, 65):
            ticks = np.linspace(0, span, len(target))
            left = ticks.astype(int)
            arc = loops[:, left] + (ticks-left)*(loops[:, left+1]-loops[:, left])
            scales = (arc.conj()*target).sum(axis=1) / (abs(arc)**2).sum(axis=1)
            errors = np.mean(abs(scales[:, None]*arc-target)**2, axis=1)
            index = np.argmin(errors)
            if errors[index] < best_error:
                best_error = errors[index]
                best_loop = loops[index]*scales[index]
    return best_loop
