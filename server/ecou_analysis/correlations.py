"""Relate spatial pair errors to local speed; compare speed profiles."""
import numpy as np
from .preprocessing import prepare, resample_xy, scale_of
from .statistics_utils import correlation
from .kinematics import motion_series
from .pressure import pressure_series


def arc_signal(m, signal, n=128):
    _, xy, speed, _, _, _ = m
    arc = np.r_[0.,np.cumsum(np.linalg.norm(np.diff(xy,axis=0),axis=1))]
    if arc[-1]<=0: return None
    arc, idx = np.unique(arc,return_index=True)
    return np.interp(np.linspace(0,arc[-1],n),arc,signal[idx])


def cross_metrics(first, second):
    _,a = prepare(first['points']); _,b = prepare(second['points'])
    error = np.linalg.norm(a-b,axis=1)/((scale_of(a)+scale_of(b))/2)
    m1,m2 = motion_series(first['points']),motion_series(second['points'])
    result = dict.fromkeys(('speed_profile_corr','speed_error_corr','acceleration_error_corr',
                            'curvature_error_corr','pressure_error_corr'))
    if m1 is None or m2 is None: return result
    for key, index in [('speed',2), ('acceleration',4), ('curvature',3)]:
        profiles = []
        for motion in (m1,m2):
            signal = motion[index]
            if signal.ndim == 2: signal = np.linalg.norm(signal,axis=1)
            profiles.append(arc_signal(motion,signal))
        if any(profile is None for profile in profiles): continue
        result[key+'_error_corr'] = correlation(np.mean(profiles,axis=0),error)
        difference = np.linalg.norm(profiles[0]-profiles[1])
        total = sum(np.linalg.norm(profile) for profile in profiles)
        result[key+'_relative_difference'] = float(difference/total) if total else None
        if key == 'speed': result['speed_profile_corr'] = correlation(*profiles)
    pressure_corr = []
    for attempt in (first,second):
        samples = pressure_series(attempt)
        if samples is None: continue
        raw,_ = prepare(attempt['points'])
        arc = np.r_[0.,np.cumsum(np.linalg.norm(np.diff(raw[:,:2],axis=0),axis=1))]
        # Compare only at observed pressure timestamps.
        times, last = np.unique(raw[::-1,2], return_index=True)
        progress = np.interp(samples[:,0],times,arc[len(raw)-1-last])/arc[-1]
        value = correlation(samples[:,1],np.interp(progress,np.linspace(0,1,len(error)),error))
        if value is not None: pressure_corr.append(value)
    if pressure_corr: result['pressure_error_corr'] = float(np.mean(pressure_corr))
    return result
