"""Pairwise geometry; preserve real size and position differences."""
import numpy as np
from scipy.stats import skew, kurtosis
from .alignment import temporal_alignment
from .preprocessing import prepare, scale_of, recorded_length
from .statistics_utils import correlation
from .spatial_score import memory_summary


def compare_attempts(first, second):
    raw_a, a = prepare(first)
    raw_b, b = prepare(second)
    scale = (scale_of(a)+scale_of(b))/2
    delta = (a-b)/scale
    errors = np.linalg.norm(delta, axis=1)
    progress = np.linspace(0, 1, len(errors))
    # Fit rotation/scale only as a separate measurement, not before raw comparison.
    ac, bc = a-a.mean(axis=0), b-b.mean(axis=0)
    u, _, vt = np.linalg.svd(bc.T@ac)
    correction = np.diag([1., np.linalg.det(u@vt)])
    rotation = u@correction@vt
    factor = float(np.sum((bc@rotation)*ac)/np.sum(bc**2))
    residual = (ac-factor*(bc@rotation))/scale
    rough = np.mean(np.linalg.norm(np.diff(delta, n=2, axis=0), axis=1))
    aligned_rough = np.mean(np.linalg.norm(np.diff(residual, n=2, axis=0), axis=1))
    spatial = memory_summary(a, b)
    da, db = np.ptp(raw_a[:, 2]), np.ptp(raw_b[:, 2])
    start_errors = np.linalg.norm(delta - delta[0], axis=1)
    start_rmse = float(np.sqrt(np.mean(start_errors**2)))
    # The first drawing is the memory target. Extra travel in the second
    # drawing must not increase the denominator of its own score.
    reference_length = recorded_length(raw_a)
    relative_rmse = start_rmse * scale / reference_length
    varied = errors.std() > 1e-12
    return {
        'common_scale_px': scale,
        'rmse': float(np.sqrt(np.mean(errors**2))),
        'median_error': float(np.median(errors)),
        'skewness': float(skew(errors)) if varied else None,
        'excess_kurtosis': float(kurtosis(errors)) if varied else None,
        'cumulative_error': np.cumsum(errors).tolist(),
        'error_vectors': delta.tolist(),
        'aligned_vectors': residual.tolist(),
        'aligned_rmse': float(np.sqrt(np.mean(np.sum(residual**2, axis=1)))),
        'fit_scale': factor,
        'translation_px': (a.mean(axis=0)-factor*b.mean(axis=0)@rotation).tolist(),
        'start_mean_px': float(start_errors.mean()*scale),
        'start_end_px': float(start_errors[-1]*scale),
        'start_rmse': start_rmse,
        'reference_length_px': reference_length,
        'rmse_fraction_of_length': relative_rmse,
        'similarity_100': spatial["score"],
        'rmse_px': spatial["rmse_px"],
        'start_offset_px': spatial["start_offset_px"],
        'start_relative_score': spatial["start_relative_score"],
        'temporal': temporal_alignment(raw_a,raw_b,scale),
        'mean_error': float(errors.mean()), 'max_error': float(errors.max()),
        'error_std': float(errors.std()), 'error_variance': float(errors.var()),
        'error_growth': float(np.polyfit(progress, errors, 1)[0]),
        'roughness': float(rough),
        'aligned_roughness': float(aligned_rough),
        'aligned_error': float(np.linalg.norm(residual, axis=1).mean()),
        'scale_ratio': float(scale_of(b)/scale_of(a)),
        'rotation_rad': float(np.arctan2(rotation[0,1], rotation[0,0])),
        'closure_first': float(np.linalg.norm(a[-1]-a[0])/scale),
        'closure_second': float(np.linalg.norm(b[-1]-b[0])/scale),
        'duration_first_ms': float(da), 'duration_second_ms': float(db),
        'duration_ratio': float(db/da) if da>0 else None,
        'error_autocorrelation': correlation(errors[:-1], errors[1:]),
        'exact_copy': bool(np.array_equal(raw_a, raw_b)),
    }
