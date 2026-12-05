"""Raw event timing. Pauses inferred from event gaps are only a proxy."""
import numpy as np
from .preprocessing import validate_points
from .statistics_utils import cv


def timing_metrics(attempt):
    raw = validate_points(attempt['points'])
    dt = np.diff(raw[:,2]); pos = dt[dt>0]
    duration = float(raw[-1,2]-raw[0,2])
    reaction = attempt.get('reactionTime')
    if not isinstance(reaction,(int,float)) or not np.isfinite(reaction) or reaction<0:
        reaction = None
    return {
        'duration_ms': duration, 'reaction_ms': reaction,
        'event_interval_cv': cv(pos),
        'median_interval_ms': float(np.median(pos)) if len(pos) else None,
        'long_gap_fraction': float(dt[dt>=150].sum()/duration) if duration>0 else None,
        'duplicate_timestamp_fraction': float(np.mean(dt==0)),
    }
