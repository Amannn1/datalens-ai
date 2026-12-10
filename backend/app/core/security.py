# Password hashing and JWT access-token helpers.

import bcrypt
from jose import jwt
from datetime import datetime, timedelta, timezone

from app.core.config import get_settings


def hash_password(password: str) -> str:
    # Generate a salted bcrypt hash; plaintext passwords never enter the database.
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    # Compare a login password against the stored bcrypt hash.
    return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))


def create_access_token(subject: str, expires_minutes: int | None = None) -> str:
    # Sign a short-lived JWT carrying only the user identifier and expiry.
    settings = get_settings()
    expiry = datetime.now(timezone.utc) + timedelta(
        minutes=expires_minutes or settings.access_token_expire_minutes
    )
    return jwt.encode(
        {"sub": subject, "exp": expiry},
        settings.secret_key,
        algorithm=settings.algorithm,
    )
