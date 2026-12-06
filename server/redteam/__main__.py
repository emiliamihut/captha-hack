"""python -m server.redteam: campania echipei rosii, din terminal."""

from __future__ import annotations

import argparse
import asyncio
import re
import sys

from ..config import ROOT
from ..store import iso_now
from .attacker import MODEL, NAIVE_GENERATOR, ClaudeAttacker, Refused, ScriptedAttacker
from .campaign import FEEDBACK, Campaign, summary
from .envfile import load_env


def parse(argv):
    parser = argparse.ArgumentParser(prog='python -m server.redteam', description='Claude încearcă să păcălească proba Ecou pe serverul pornit local.')
    parser.add_argument('--iterations', type=int, default=4, help='runde de îmbunătățire (implicit 4)')
    parser.add_argument('--trials', type=int, default=3, help='sesiuni noi pe rundă, pentru rata de trecere (implicit 3)')
    parser.add_argument('--feedback', choices=FEEDBACK, default='checks',
                        help='verdict = doar verdictul, ca un atacator real; checks = și verificările (implicit); source = și codul regulilor')
    parser.add_argument('--effort', choices=('low', 'medium', 'high', 'xhigh', 'max'), default='high')
    parser.add_argument('--max-cost', type=float, default=10.0, help='nu mai cere runde noi peste atâția dolari (implicit 10)')
    parser.add_argument('--dry-run', action='store_true', help='fără API: un generator simplu, ca să verifici circuitul')
    return parser.parse_args(argv)


def main(argv=None) -> int:
    args = parse(argv)
    load_env(ROOT / '.env')
    if args.dry_run:
        attacker = ScriptedAttacker([NAIVE_GENERATOR])
    else:
        try:
            attacker = ClaudeAttacker(effort=args.effort)
        except ImportError:
            print('Lipsește pachetul anthropic. Rulează: npm run setup', file=sys.stderr)
            return 2
    out_dir = ROOT / 'data' / 'redteam' / re.sub(r'[:.]', '-', iso_now())
    who = 'generator simplu, fără API' if args.dry_run else f'{MODEL}, effort {args.effort}, plafon ${args.max_cost:g}'
    print(f'Echipa roșie Ecou: {args.iterations} runde × {args.trials} sesiuni, feedback „{args.feedback}”, {who}')
    print(f'Rezultate: {out_dir}')
    campaign = Campaign(attacker, iterations=args.iterations, trials=args.trials, feedback=args.feedback,
                        out_dir=out_dir, max_cost=None if args.dry_run else args.max_cost)
    try:
        report = asyncio.run(campaign.run())
    except Refused as error:
        print(f'Modelul a refuzat cererea: {error}', file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print('\nOprit. Rundele terminate sunt salvate.', file=sys.stderr)
        return 130
    except Exception as error:
        if type(error).__name__ == 'AuthenticationError':
            print('Cheia API lipsește sau e greșită: pune ANTHROPIC_API_KEY=... în fișierul .env din rădăcina proiectului.', file=sys.stderr)
            return 2
        raise
    print(summary(report))
    return 0


if __name__ == '__main__':
    sys.exit(main())
