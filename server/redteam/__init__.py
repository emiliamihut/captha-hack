"""Echipa rosie pentru Ecou: un model Claude scrie generatoare de desene false, le
incearca pe serverul nostru pornit local si le imbunatateste din rezultate.

  python -m server.redteam --dry-run     tot circuitul, fara API (gratuit)
  python -m server.redteam               4 runde cu Claude Opus 5.5 (cheia din .env)

Ruleaza doar impotriva unei copii a serverului pornite aici, pe un folder temporar:
desenele false nu ajung in data/ecou. Rezultatele raman in data/redteam/.
"""
