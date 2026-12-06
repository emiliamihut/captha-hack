"""Build descriptive 5th–95th percentile bands from consenting participants.

Input: JSON list of trusted, labelled human sessions with anonymous participantId.
Keep separate participants for validation; never use public self-reported labels.
"""
import argparse
import json
from collections import defaultdict
import numpy as np
from .main import analyze
from .classifier import features, FEATURES, REFERENCE_VERSION


def build_reference(sessions):
    groups = defaultdict(lambda: defaultdict(list))
    for session in sessions:
        participant = session.get('participantId')
        if session.get('kind') != 'human' or not isinstance(participant,str) or not participant:
            continue
        result = analyze(session)
        if result['shape'] == 'unknown' or result['device'] == 'unknown' or 'pair' not in result['metrics']:
            continue
        groups[f"{result['shape']}:{result['device']}"][participant].append(features(result['metrics']))
    output = {'version':REFERENCE_VERSION,'groups':{}}
    for key, participants in groups.items():
        bands = {}
        for name in FEATURES:
            # Equal weight for each person: use their median across repeated trials.
            values = [np.median([s[name] for s in trials if name in s]) for trials in participants.values() if any(name in s for s in trials)]
            if len(values)>=20:
                bands[name] = np.quantile(values,[.05,.95]).tolist()
        output['groups'][key] = {'participants':len(participants),'bands':bands,'human_threshold':None}
    return output


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('input'); parser.add_argument('output')
    args=parser.parse_args()
    with open(args.input,encoding='utf-8') as f: sessions=json.load(f)
    with open(args.output,'w',encoding='utf-8') as f: json.dump(build_reference(sessions),f,indent=2,allow_nan=False)
