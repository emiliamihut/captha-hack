"""Coduri QR pentru pagina de dispozitiv: telefonul o deschide (si se leaga) scanand ecranul calculatorului."""

from __future__ import annotations

import io

import segno


def qr_svg(text: str) -> str:
    """SVG scalabil, alb-negru, pentru pagina principala."""
    code = segno.make(text, error='m', micro=False)  # marimea se alege singura
    out = io.BytesIO()
    code.save(out, kind='svg', scale=4, border=2, dark='#000', light='#fff', xmldecl=False, omitsize=True)
    return out.getvalue().decode('utf-8')
