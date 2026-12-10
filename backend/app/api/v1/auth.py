# Authentication endpoints for registration, login, guest bootstrap, logout, and user lookup.

import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.security import create_access_token, hash_password, verify_password
from app.database.session import get_db
from app.models.models import User
from app.schemas.auth import LoginRequest, RegisterRequest, TokenResponse, UserResponse


router = APIRouter(prefix="/auth", tags=["authentication"])
_GUEST_DOMAIN = "@guest.local"


def is_guest_email(email: str) -> bool:
    return email.lower().endswith(_GUEST_DOMAIN)


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> UserResponse:
    # Normalize the email and create a salted-password user record.
    normalized_email = str(payload.email).lower()
    if is_guest_email(normalized_email):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Reserved guest email domain cannot be registered")
    existing = db.query(User).filter(User.email == normalized_email).first()
    if existing:
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists")
    user = User(
        email=normalized_email,
        hashed_password=hash_password(payload.password),
        display_name=payload.display_name,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user_to_response(user)


@router.post("/guest", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def create_guest_session(db: Session = Depends(get_db)) -> TokenResponse:
    # Issue an isolated guest workspace JWT so first-time visitors land directly on Home.
    guest = User(
        email=f"guest-{uuid.uuid4().hex}{_GUEST_DOMAIN}",
        hashed_password=hash_password(uuid.uuid4().hex + "A1!"),
        display_name="Guest Analyst",
    )
    db.add(guest)
    db.commit()
    db.refresh(guest)
    return TokenResponse(access_token=create_access_token(str(guest.id)))


@router.post("/upgrade-guest", response_model=UserResponse)
def upgrade_guest(
    payload: RegisterRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> UserResponse:
    # Convert an active guest account into a permanent registered user while retaining all datasets/reports.
    if not is_guest_email(user.email):
        raise HTTPException(status.HTTP_409_CONFLICT, "Account is already registered")
    normalized_email = str(payload.email).lower()
    if is_guest_email(normalized_email):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Please use a non-guest email address")
    existing = db.query(User).filter(User.email == normalized_email).first()
    if existing:
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists")
    user.email = normalized_email
    user.hashed_password = hash_password(payload.password)
    user.display_name = payload.display_name
    db.commit()
    db.refresh(user)
    return user_to_response(user)


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    # Validate credentials and issue a signed access token for the client.
    user = db.query(User).filter(User.email == str(payload.email).lower()).first()
    if user is None or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password")
    return TokenResponse(access_token=create_access_token(str(user.id)))


@router.post("/logout")
def logout(user: User = Depends(get_current_user)) -> dict[str, str]:
    # JWT logout is stateless; the frontend removes the token after this acknowledgement.
    del user
    return {"status": "logged_out"}


@router.get("/me", response_model=UserResponse)
def me(user: User = Depends(get_current_user)) -> UserResponse:
    # Return the authenticated user's public profile fields.
    return user_to_response(user)


def user_to_response(user: User) -> UserResponse:
    # Keep ORM details out of the public authentication response.
    return UserResponse(
        id=str(user.id),
        email=user.email,
        display_name=user.display_name,
        is_active=user.is_active,
        is_guest=is_guest_email(user.email),
    )
