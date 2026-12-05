"""Time-domain motion, normalized by drawing size. Missing data stays missing."""
import numpy as np
from scipy.signal import savgol_filter, find_peaks
from .preprocessing import validate_points, time_resample, scale_of
from .statistics_utils import cv, correlation


def motion_series(points):
    raw = validate_points(points)
    sampled = time_resample(raw)
    if sampled is None or scale_of(raw[:, :2]) <= 0:
        return None
    t, xy = sampled
    xy = (xy-xy[0])/scale_of(raw[:, :2])
    dt = t[1]-t[0]
    window = min(9, len(t) if len(t)%2 else len(t)-1)
    smooth = savgol_filter(xy, window, 3, axis=0)
    velocity = np.gradient(smooth, dt, axis=0)
    acceleration = np.gradient(velocity, dt, axis=0)
    jerk = np.gradient(acceleration, dt, axis=0)
    speed = np.linalg.norm(velocity, axis=1)
    cross = velocity[:,0]*acceleration[:,1]-velocity[:,1]*acceleration[:,0]
    curvature = np.abs(cross)/np.maximum(speed, 1e-8)**3
    return t, smooth, speed, curvature, acceleration, jerk


def motion_metrics(points):
    m = motion_series(points)
    if m is None:
        return dict.fromkeys(('mean_speed','speed_cv','acceleration_mean','normalized_jerk','speed_curvature_corr','speed_curvature_slope','speed_peaks'))
    t, xy, speed, curvature, acceleration, jerk = m
    valid = (speed > max(1e-8, speed.max()*0.05)) & (curvature>1e-6)
    x, y = np.log(curvature[valid]), np.log(speed[valid])
    corr = correlation(x,y)
    slope = float(np.polyfit(x,y,1)[0]) if corr is not None else None
    length = np.linalg.norm(np.diff(xy,axis=0),axis=1).sum()
    return {
        'mean_speed': float(speed.mean()), 'speed_cv': cv(speed),
        'acceleration_mean': float(np.linalg.norm(acceleration,axis=1).mean()),
        'normalized_jerk': float(np.trapezoid(np.sum(jerk**2,axis=1), t)*t[-1]**5/length**2) if length>0 else None,
        'speed_curvature_corr': corr, 'speed_curvature_slope': slope,
        'speed_peaks': int(len(find_peaks(speed,prominence=max(1e-8,speed.max()*0.1))[0])),
    }
