"""Private engine entry point. Input follows the existing Node session format."""
import numpy as np
from .variation import compare_attempts
from .geometry import shape_metrics
from .kinematics import motion_metrics
from .timing import timing_metrics
from .pressure import pressure_metrics
from .correlations import cross_metrics
from .classifier import classify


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
    pair = compare_attempts(a,b)
    metrics = {'pair':pair,'geometry':[shape_metrics(x['points'],shape) for x in attempts],
               'motion':[motion_metrics(x['points']) for x in attempts],
               'pressure':[pressure_metrics(x) for x in attempts],
               'timing':[timing_metrics(x) for x in attempts],
               'cross':cross_metrics(attempts[0],attempts[1])}
    if len(attempts)==3:
        c=attempts[2]['points']
        metrics['third']={'error_1_3':compare_attempts(a,c)['mean_error'],
                          'error_2_3':compare_attempts(b,c)['mean_error']}
    return {**classify(metrics,shape,device,reference),'shape':shape,'device':device,'metrics':metrics}
