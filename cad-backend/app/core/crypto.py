"""
Symmetric encryption for user-supplied secrets (BYOK OpenRouter keys).

Unlike the fcn_ API keys (hashed — we only ever verify them), BYOK keys must be
recoverable to forward to OpenRouter, so they are Fernet-encrypted at rest with
a key derived from JWT_SECRET_KEY. Rotating JWT_SECRET_KEY invalidates stored
BYOK keys — users just re-enter them.
"""
import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import settings


def _fernet() -> Fernet:
    digest = hashlib.sha256(settings.JWT_SECRET_KEY.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_secret(plaintext: str) -> str:
    return _fernet().encrypt(plaintext.encode()).decode()


def decrypt_secret(ciphertext: str) -> str:
    """Raises ValueError if the ciphertext is invalid (e.g. secret rotated)."""
    try:
        return _fernet().decrypt(ciphertext.encode()).decode()
    except InvalidToken:
        raise ValueError("Stored secret cannot be decrypted (encryption key changed)")
