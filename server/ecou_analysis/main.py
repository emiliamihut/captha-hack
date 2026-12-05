"""Private engine entry point. Input follows the existing Node session format."""
import numpy as np
from .variation import compare_attempts
from .geometry import shape_metrics
from .kinematics import motion_metrics
from .timing import timing_metrics
from .pressure import pressure_metrics
from .correlations import cross_metrics
from .classifier import classify
from .model_score import timed_score
from .spatial_score import observed_outline, ideal_comparison, memory_summary, speed_variability
from .preprocessing import validate_points, large_gaps, prepare


def analyze(session, reference=None):
    attempts = session.get('attempts',[])
    if not isinstance(attempts,list) or len(attempts) not in (2,3):
        raise ValueError('Expected two or three attempts')
    if not all(isinstance(a,dict) and 'points' in a for a in attempts):
        raise ValueError('Each attempt must contain points')
    shape = session.get('challenge',{}).get('shape',session.get('shape','unknown'))
    if shape not in ('circle','heart','star','eight','spiral','unknown'):
        raise ValueError('Unknown shape')
    device = session.get('device','unknown')
    a,b = (attempts[i]['points'] for i in (0,1))
    outlines = [observed_outline(p) for p in (a,b)]
    spatial = {'ideals':[ideal_comparison(xy, shape) for xy in outlines], 'memory':None,
               'speed_variability':speed_variability(a,b)}
    gaps = [np.any(large_gaps(np.diff(validate_points(x['points'], allow_gaps=True)[:,2]))) for x in attempts]
    if any(gaps):
        # Only the observed timestamps are comparable across a recording interruption.
        scores = [timed_score(p, shape, None) for p in (a,b)]
        return {'verdict':'unclear','score':None,'calibrated':False,'shape':shape,'device':device,
                'metrics':{'timed_model':scores,'sampling_gap':True,'spatial':spatial}}
    # Compare identical arc-length samples in original canvas coordinates.
    # Do not compress an interrupted trace into an apparently complete one.
    spatial['memory'] = memory_summary(prepare(a)[1], prepare(b)[1])
    pair = compare_attempts(a,b)
    metrics = {'spatial':spatial,'pair':pair,'geometry':[shape_metrics(x['points'],shape) for x in attempts],
               'motion':[motion_metrics(x['points']) for x in attempts],
               'pressure':[pressure_metrics(x) for x in attempts],
               'timing':[timing_metrics(x) for x in attempts],
               'cross':cross_metrics(attempts[0],attempts[1])}
    metrics['timed_model'] = [timed_score(p,shape,g['prediction'])
                              for p,g in zip((a,b),metrics['geometry'])]
    if len(attempts)==3:
        c=attempts[2]['points']
        metrics['third']={'error_1_3':compare_attempts(a,c)['mean_error'],
                          'error_2_3':compare_attempts(b,c)['mean_error']}
    return {**classify(metrics,shape,device,reference),'shape':shape,'device':device,'metrics':metrics}
