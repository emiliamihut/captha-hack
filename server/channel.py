"""Partea de server a canalului catre dispozitiv, v2.

Dispozitivul are o cheie P-256, iar tot ce ii trimit probele ajunge criptat pentru ea.
Aceiasi pasi ii fac pagina de telefon (shared/device-channel.js) si playerul de trackpad
(player.swift):

  salut       serverul trimite { v, nonce, key, enrolled }; key e cheia lui efemera
  chei        HKDF-SHA256(ECDH(dispozitiv, key), salt = nonce, info = LABEL | key | cheia dispozitivului)
              64 de octeti: primii 32 pentru dovada, ultimii 32 pentru criptare
  dovada      HMAC-SHA256(cheia de dovada, "proof"): doar cine are cheia privata o poate face
  inscriere   HMAC-SHA256(cheia de inscriere, ENROLL_LABEL | nonce | key | cheia dispozitivului)
  cadru       { n, data }: AES-256-GCM, iv = 4 zerouri | n pe 8 octeti, aad = numele evenimentului
              n creste la fiecare cadru; textul clar are mereu un multiplu de FRAME_BYTES,
              ca lungimea sa nu spuna ce cifra e inauntru

Cheile publice sunt puncte necomprimate (65 de octeti). Tot ce e binar circula ca base64url.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import re

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from .shared import ENROLL_LABEL, LABEL, NONCE_BYTES, PROOF_TEXT, PUBLIC_KEY_BYTES, VERSION, pack

KEY_TEXT_LENGTH = -(-PUBLIC_KEY_BYTES * 4 // 3)
_BASE64URL = re.compile(r'[A-Za-z0-9_-]*')


def to_base64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode('ascii')


def from_base64url(text):
    """Octetii din text, sau None daca nu e base64url."""
    if not isinstance(text, str) or not _BASE64URL.fullmatch(text) or len(text) % 4 == 1:
        return None
    return base64.urlsafe_b64decode(text + '=' * (-len(text) % 4))


class PublicKey:
    def __init__(self, raw: bytes, point):
        self.raw = raw
        self.point = point
        self.text = to_base64url(raw)
        self.id = to_base64url(hashlib.sha256(raw).digest())[:16]


def parse_public_key(text):
    """Cheia publica trimisa de dispozitiv, sau None daca nu e un punct P-256."""
    if not isinstance(text, str) or len(text) != KEY_TEXT_LENGTH:
        return None
    raw = from_base64url(text)
    if raw is None or len(raw) != PUBLIC_KEY_BYTES or raw[0] != 4:
        return None
    try:
        point = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), raw)  # arunca daca nu e pe curba
    except ValueError:
        return None
    return PublicKey(raw, point)


def _same(given, expected: bytes) -> bool:
    data = from_base64url(given)
    return data is not None and hmac.compare_digest(data, expected)


class Handshake:
    """Salutul unei conexiuni de dispozitiv: chei noi la fiecare conectare.

      challenge                    ce primeste dispozitivul (fara `enrolled`, pe care il pune apelantul)
      proves(reply)                dispozitivul are cheia privata
      enrolls(reply, enroll_key)   dispozitivul stie cheia de inscriere
      seal(event, message)         cadrul criptat pentru acest dispozitiv, legat de numele evenimentului
    """

    def __init__(self, device: PublicKey):
        private = ec.generate_private_key(ec.SECP256R1())
        self._server_raw = private.public_key().public_bytes(
            serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
        )
        self._device_raw = device.raw
        self._nonce = os.urandom(NONCE_BYTES)
        shared = private.exchange(ec.ECDH(), device.point)
        info = LABEL.encode() + self._server_raw + device.raw
        okm = HKDF(algorithm=hashes.SHA256(), length=64, salt=self._nonce, info=info).derive(shared)
        self._proof = hmac.new(okm[:32], PROOF_TEXT.encode(), hashlib.sha256).digest()
        self._cipher = AESGCM(okm[32:])
        self._count = 0
        self.challenge = {'v': VERSION, 'nonce': to_base64url(self._nonce), 'key': to_base64url(self._server_raw)}

    def proves(self, reply) -> bool:
        return isinstance(reply, dict) and _same(reply.get('proof'), self._proof)

    def enrolls(self, reply, enroll_key: str) -> bool:
        message = ENROLL_LABEL.encode() + self._nonce + self._server_raw + self._device_raw
        expected = hmac.new(enroll_key.encode('utf-8'), message, hashlib.sha256).digest()
        return isinstance(reply, dict) and _same(reply.get('enroll'), expected)

    def seal(self, event: str, message) -> dict:
        self._count += 1
        iv = bytes(4) + self._count.to_bytes(8, 'big')
        data = self._cipher.encrypt(iv, pack(message), event.encode('utf-8'))  # text cifrat + eticheta
        return {'n': self._count, 'data': to_base64url(data)}
