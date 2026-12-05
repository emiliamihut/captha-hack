"""Shape measurements. Reference matching is descriptive, not a drawing exam."""
import numpy as np
from .preprocessing import prepare, scale_of
from .templates import ideal_shape
from .prediction import prefix_outline


def normalized(xy):
    centered = xy - xy.mean(axis=0)
    return centered / scale_of(xy)


def template_error(xy, shape):
    if shape not in ('circle', 'heart', 'star'):
        return None
    a, ref = normalized(xy), normalized(ideal_shape(shape, len(xy)))
    # Symmetric nearest-point distance tolerates different start/drawing directions.
    d = np.linalg.norm(a[:, None] - ref[None, :], axis=2)
    return float((d.min(axis=0).mean() + d.min(axis=1).mean())/2)


def fit_circle(xy):
    """Estimate a circle from positions in CSS pixels, in centered coordinates."""
    origin = xy.mean(axis=0)
    offsets = xy - origin
    squared = np.sum(offsets**2, axis=1)
    center, _, rank, _ = np.linalg.lstsq(2 * offsets, squared - squared.mean(), rcond=0.01)
    if rank < 2:
        return None  # An almost straight segment cannot define a stable circle.
    radius = np.sqrt(squared.mean() + center @ center)
    return origin + center, float(radius)


def circle_comparison(xy):
    # prepare() samples equal distances, so this is the first quarter of the line.
    split = len(xy) // 4
    initial = fit_circle(xy[:split])
    final = fit_circle(xy)
    if initial is None or final is None:
        return None
    center, radius = initial
    distances = np.linalg.norm(xy[split:] - center, axis=1)
    return {
        'initial_radius_px': radius,
        'final_radius_px': final[1],
        'deviation_px': float(np.abs(distances - radius).mean()),
    }


def shape_metrics(points, shape):
    raw, xy = prepare(points)
    scale = scale_of(xy)
    perimeter = np.linalg.norm(np.diff(xy, axis=0), axis=1).sum() + np.linalg.norm(xy[-1]-xy[0])
    area = abs(np.sum(xy[:, 0]*np.roll(xy[:, 1], -1)-xy[:, 1]*np.roll(xy[:, 0], -1)))/2
    center = xy.mean(axis=0)
    mirror = xy.copy(); mirror[:, 0] = 2*center[0]-mirror[:, 0]
    symmetry = np.linalg.norm(xy[:, None]-mirror[None, :], axis=2).min(axis=1).mean()/scale
    radius = np.linalg.norm(xy-center, axis=1)
    return {
        'closure': float(np.linalg.norm(xy[-1]-xy[0])/scale),
        'circularity': float(4*np.pi*area/perimeter**2),
        'radial_cv': float(radius.std()/radius.mean()),
        'vertical_asymmetry': float(symmetry),
        'template_error': template_error(xy, shape),
        'prediction': prefix_outline(raw[:, :2], shape),
        'circle_comparison': circle_comparison(xy) if shape == 'circle' else None,
    }
