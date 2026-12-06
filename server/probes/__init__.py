"""Probele serverului.

Contractul unei probe. Serverul comun se ocupa de sesiuni, incercari, termen-limita,
dispozitiv si verdictul sesiunii; proba spune doar ce cere si cum judeca raspunsul.

  id            numele din URL: /api/sessions/:sid/probes/<id>/... si pagina /<id>/
  title         titlul afisat
  description   o propozitie pentru cardul din pagina principala
  needs_device  True daca proba nu poate porni fara un dispozitiv legat
  max_attempts  cate porniri poate folosi o sesiune, separat de rezultatele neconcludente
  ttl_ms        cat timp are omul de la pornire pana la ultimul raspuns

  start(ctx)            -> ce are voie sa vada pagina (un dict simplu)
  submit(ctx, payload)  -> { 'result': { 'verdict', 'score', 'details' } }  proba s-a terminat
                        -> { 'next': { ... } }                               mai urmeaza un pas

`verdict` e "human", "unclear" sau "bot". `score` e intre 0 si 1 sau None.
`details` ajunge la pagina: nu puneti in el raspunsul corect.
Ambele functii pot fi async. Pentru un raspuns gresit ca forma:
  raise HttpError(400, 'bad_payload', 'mesaj')   # proba ramane pornita

ctx:
  secret                         dict gol la pornire; ramane pe server pana la final
  attempt                        a cata pornire e (de la 1)
  now()                          ceasul serverului in ms (in teste poate fi fals)
  send_to_device(type, payload)  mesaj catre dispozitivul legat; intoarce False daca lipseste
  send_to_page(type, payload)    mesaj catre pagina
  brightness_playback(id, by)    ce s-a ales de redarea `id` pe helperul de luminozitate
  save(record)                   (async) scrie un fisier in data/<id>/ si ii intoarce calea
  memory                         dict al probei, gol la pornirea serverului; ramane intre sesiuni
  log(error)                     jurnalul serverului
"""

from __future__ import annotations

from .brightness import probe as brightness
from .ecou import probe as ecou
from .haptic import probe as haptic


def default_probes() -> dict:
    return {probe.id: probe for probe in (haptic, ecou, brightness)}
