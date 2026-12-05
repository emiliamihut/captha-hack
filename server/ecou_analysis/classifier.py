"""Human-reference compatibility score, not a probability of humanity.

No hard verdict from unusual motion. Uncalibrated or outlying samples abstain.
"""
import numpy as np

# Weak/correlated signals are deliberately not counted multiple times.
REFERENCE_VERSION = 2
FEATURES = ('pair.mean_error','pair.error_growth','pair.roughness','pair.error_autocorrelation',
            'pair.duration_ratio','motion.speed_cv','motion.speed_curvature_corr',
            'timing.event_interval_cv','cross.speed_profile_corr','cross.speed_error_corr',
            'pressure.std','pressure.speed_corr','pressure.curvature_corr')


def features(metrics):
    result = {f'pair.{k}':v for k,v in metrics['pair'].items() if isinstance(v,(int,float)) and not isinstance(v,bool)}
    for group in ('motion','timing','pressure'):
        for k in metrics[group][0]:
            values = [m[k] for m in metrics[group] if m[k] is not None and not isinstance(m[k],bool)]
            if values: result[f'{group}.{k}'] = float(np.mean(values))
    result.update({f'cross.{k}':v for k,v in metrics['cross'].items() if v is not None})
    return {k:result[k] for k in FEATURES if k in result and np.isfinite(result[k])}


def classify(metrics, shape, device, reference=None):
    # Version 1 used aligned roughness and a different feature set.
    if (reference or {}).get('version') != REFERENCE_VERSION:
        reference = None
    group = (reference or {}).get('groups',{}).get(f'{shape}:{device}',{})
    bands = group.get('bands',{})
    current = features(metrics)
    selected = {k:(lo,hi) for k,(lo,hi) in bands.items() if k in current and k in FEATURES}
    calibrated = group.get('participants',0)>=20 and sum(not k.startswith('pressure.') for k in selected)>=5
    if not calibrated:
        return {'verdict':'unclear','score':None,'calibrated':False,'feature_count':len(selected)}
    score = sum(lo<=current[k]<=hi for k,(lo,hi) in selected.items())/len(selected)
    # Cutoffs must be chosen by the team on independent validation data.
    threshold = group.get('human_threshold')
    human = threshold is not None and 0<=threshold<=1 and score>=threshold and not metrics['pair']['exact_copy']
    return {'verdict':'human' if human else 'unclear','score':float(score),'calibrated':True,'feature_count':len(selected)}
