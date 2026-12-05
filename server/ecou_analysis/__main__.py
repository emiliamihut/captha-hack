"""JSON over stdin/stdout: python -m server.ecou_analysis [--reference FILE]."""
import argparse
import json
import sys
from .main import analyze


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--reference')
    args=parser.parse_args()
    try:
        ref=None
        if args.reference:
            with open(args.reference,encoding='utf-8') as file: ref=json.load(file)
        session=json.load(sys.stdin)
        print(json.dumps(analyze(session,ref),allow_nan=False))
    except (ValueError,TypeError,KeyError,OSError) as exc:
        print(json.dumps({'error':str(exc),'verdict':'unclear','score':None}))
        return 2
    return 0

if __name__=='__main__':
    sys.exit(main())
