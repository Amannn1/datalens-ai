"""initial schema

Revision ID: 20261205_001
Revises:
Create Date: 2026-12-05
"""

# Creates the initial relational schema for the assistant.

from alembic import op

from app.database.session import Base
from app.models import all_models  # noqa: F401


revision = "20261205_001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Create all tables and indexes for the MVP schema.
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind)


def downgrade() -> None:
    # Drop the schema through SQLAlchemy metadata for local rollback.
    Base.metadata.drop_all(bind=op.get_bind())
