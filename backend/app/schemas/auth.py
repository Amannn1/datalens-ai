# Pydantic schemas for authentication requests and responses.

from pydantic import BaseModel, EmailStr, Field


# Registration payload with basic password and display-name validation.
class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    display_name: str = Field(min_length=1, max_length=120)


# Login credentials accepted by the authentication endpoint.
class LoginRequest(BaseModel):
    email: EmailStr
    password: str


# Bearer token returned after a successful login.
class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


# Public user fields safe to return to the frontend.
class UserResponse(BaseModel):
    id: str
    email: str
    display_name: str
    is_active: bool
    is_guest: bool = False
