"""Time correspondence on a common relative-time grid."""
import numpy as np
from .preprocessing import time_resample


def temporal_alignment(raw_a, raw_b, scale, n=128, band=16):
    traces = []
    for raw in (raw_a, raw_b):
        samples = time_resample(raw)
        if samples is None:
            return None
        t, xy = samples
        grid = np.linspace(t[0], t[-1], n)
        trace = np.column_stack([np.interp(grid, t, axis) for axis in xy.T])
        traces.append((trace - trace[0]) / scale)
    a, b = traces
    distances = np.linalg.norm(a[:, None] - b, axis=2)
    costs = np.full((n+1, n+1), np.inf)
    costs[0, 0] = 0
    parents = {}
    for i in range(1, n+1):
        for j in range(max(1, i-band), min(n, i+band)+1):
            previous = min(((i-1,j-1), (i-1,j), (i,j-1)), key=lambda p: costs[p])
            costs[i,j] = distances[i-1,j-1] + costs[previous]
            parents[i,j] = previous
    path = []
    i = j = n
    while i or j:
        path.append([i-1, j-1])
        i, j = parents[i,j]
    return {'relative_time_rmse': float(np.sqrt(np.mean(distances.diagonal()**2))),
            'dtw_total': float(costs[n,n]), 'dtw_mean': float(costs[n,n]/len(path)),
            'band_samples': band, 'path': path[::-1]}
