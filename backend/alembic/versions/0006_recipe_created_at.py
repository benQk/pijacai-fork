# — datum nastanka verzije recepture.
"""Datum nastanka verzije recepture.

Revision ID: 0006_recipe_created_at
Revises: 0005_quality_measurements
"""
from alembic import op
import sqlalchemy as sa


revision = "0006_recipe_created_at"
down_revision = "0005_quality_measurements"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "recipe",
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )


def downgrade() -> None:
    op.drop_column("recipe", "created_at")
