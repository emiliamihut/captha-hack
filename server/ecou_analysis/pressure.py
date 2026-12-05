"""Optional pressure. A constant default from a mouse is not sensor evidence."""
import numpy as np
from .statistics_utils import correlation
from .kinematics import motion_series


def pressure_series(attempt):
    points = attempt['points']
    if len(points)==0 or not isinstance(points[0],dict):
        return None
    # A trackpad can also report pointerType=mouse; rely on explicit capability
    # or a varying pen/touch pressure stream, never on a constant 0.5 default.
    pointer = attempt.get('pointerType', points[0].get('pointerType','unknown'))
    if pointer not in ('touch','pen') and attempt.get('pressureSupported') is not True:
        return None
    try:
        samples = [(float(p['t']),float(p['pressure'])) for p in points if p.get('type') not in ('pointerup','pointercancel') and p.get('pressure') is not None and 0<float(p['pressure'])<=1]
        a = np.asarray(samples,dtype=float)
    except (ValueError,TypeError,KeyError):
        return None
    if len(a)<8 or not np.isfinite(a).all() or np.ptp(a[:,1])<1e-4:
        return None
    return a


def pressure_metrics(attempt):
    p = pressure_series(attempt)
    result = {'available':p is not None,'mean':None,'std':None,'speed_corr':None,'curvature_corr':None}
    if p is None: return result
    result.update(mean=float(p[:,1].mean()),std=float(p[:,1].std()))
    motion = motion_series(attempt['points'])
    if motion is not None:
        t, _, speed, curvature, _, _ = motion
        start = attempt['points'][0]['t']
        pt = (p[:,0]-start)/1000
        mask = (t>=pt[0]) & (t<=pt[-1])
        values = np.interp(t[mask],pt,p[:,1])
        result['speed_corr'] = correlation(values,speed[mask])
        result['curvature_corr'] = correlation(values,curvature[mask])
    return result
