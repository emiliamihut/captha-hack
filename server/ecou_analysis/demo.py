"""Offline synthetic fixtures to check the engine, NOT real human data."""
import json
import argparse
import numpy as np
from .templates import ideal_shape
from .main import analyze


def trace(shape, n=128):
    return np.column_stack((ideal_shape(shape,n)*240+[400,300],np.linspace(0,2500,n)))


def fixture(shape, kind):
    a=trace(shape); b=a.copy()
    if kind=='scaled':
        b[:,:2]=b[0,:2]+1.15*(b[:,:2]-b[0,:2]); b[:,2]*=1.1
    elif kind=='noisy':
        rng=np.random.default_rng(42); b[:,:2]+=rng.normal(0,2,b[:,:2].shape); b[0]=a[0]
    return {'kind':kind,'device':'synthetic','challenge':{'shape':shape},'attempts':[{'points':a.tolist()},{'points':b.tolist()}]}


if __name__=='__main__':
    p=argparse.ArgumentParser(); p.add_argument('--json',action='store_true'); p.add_argument('--shape',choices=['circle','heart','star'],default='circle'); p.add_argument('--kind',choices=['copy','scaled','noisy'],default='scaled'); args=p.parse_args()
    if args.json: print(json.dumps(fixture(args.shape,args.kind)))
    else:
        print('shape   fixture     mean_error   roughness    exact_copy')
        for shape in ('circle','heart','star'):
            for kind in ('copy','scaled','noisy'):
                m=analyze(fixture(shape,kind))['metrics']['pair']
                print(f"{shape:7} {kind:10} {m['mean_error']:10.5f} {m['roughness']:12.6f} {str(m['exact_copy']):>10}")
