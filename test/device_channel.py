"""Partea de dispozitiv a canalului v2, pentru teste: aceiasi pasi ca shared/device-channel.js
(pagina de telefon) si player.swift (trackpadul). Partea de server e in server/channel.py."""

from __future__ import annotations

import hashlib
import hmac

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from server.channel import from_base64url, to_base64url
from server.shared import ENROLL_LABEL, LABEL, NONCE_BYTES, PROOF_TEXT, PUBLIC_KEY_BYTES, SEALED_EVENTS, VERSION, unpack


def generate_device_key():
    return ec.generate_private_key(ec.SECP256R1())


def _raw(keys) -> bytes:
    return keys.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)


def public_key_of(keys) -> str:
    """Cheia publica asa cum o primeste serverul la conectare."""
    return to_base64url(_raw(keys))


class Channel:
    """Raspunsul la 'device:challenge'.

      reply                ce se trimite inapoi serverului: { proof } si, la inscriere, { enroll }
      open(event, frame)   mesajul din cadrul primit ca `event`; arunca la cadre straine, stricate,
                           reluate sau facute pentru alt eveniment
    """

    def __init__(self, keys, challenge, enroll_key=None):
        nonce = from_base64url(challenge.get('nonce'))
        server_raw = from_base64url(challenge.get('key'))
        if challenge.get('v') != VERSION or nonce is None or server_raw is None \
                or len(nonce) != NONCE_BYTES or len(server_raw) != PUBLIC_KEY_BYTES:
            raise ValueError('bad challenge')
        device_raw = _raw(keys)
        server_key = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), server_raw)
        shared = keys.exchange(ec.ECDH(), server_key)
        info = LABEL.encode() + server_raw + device_raw
        okm = HKDF(algorithm=hashes.SHA256(), length=64, salt=nonce, info=info).derive(shared)
        self._cipher = AESGCM(okm[32:])
        self._last = 0  # numarul ultimului cadru deschis

        self.reply = {'proof': to_base64url(hmac.new(okm[:32], PROOF_TEXT.encode(), hashlib.sha256).digest())}
        if not challenge.get('enrolled') and enroll_key:
            message = ENROLL_LABEL.encode() + nonce + server_raw + device_raw
            self.reply['enroll'] = to_base64url(hmac.new(enroll_key.encode('utf-8'), message, hashlib.sha256).digest())

    def open(self, event: str, frame):
        if event not in SEALED_EVENTS:
            raise ValueError('unknown event')
        number = frame.get('n') if isinstance(frame, dict) else None
        if isinstance(number, bool) or not isinstance(number, int) or number <= self._last:
            raise ValueError('frame out of order')
        data = from_base64url(frame.get('data'))
        if data is None:
            raise ValueError('bad base64url')
        plain = self._cipher.decrypt(bytes(4) + number.to_bytes(8, 'big'), data, event.encode('utf-8'))
        self._last = number
        return unpack(plain)
