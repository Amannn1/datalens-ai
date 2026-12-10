# Pydantic schemas for dataset metadata and cleaning decisions.

from pydantic import BaseModel, Field


# Dataset metadata returned by protected dataset endpoints.
class DatasetResponse(BaseModel):
    id: str
    name: str
    original_filename: str
    size_bytes: int
    status: str
    row_count: int | None = None
    column_count: int | None = None
    created_at: str


# Small tabular preview used by the dataset inspection UI.
class DatasetPreview(BaseModel):
    columns: list[dict]
    rows: list[dict]


# One proposed cleaning action and its expected impact.
class CleaningProposal(BaseModel):
    operation_id: str
    operation: str
    column: str | None = None
    reason: str
    risk: str
    affected_rows: int
    parameters: dict = Field(default_factory=dict)
    preview: dict = Field(default_factory=dict)


# Explicit approval or rejection for a single cleaning operation.
class CleaningDecision(BaseModel):
    operation_id: str
    decision: str = Field(pattern="^(approve|reject)$")
    parameters: dict | None = None


# Batch approval or rejection for multiple proposed operations.
class CleaningBatchDecision(BaseModel):
    operation_ids: list[str] = Field(min_length=1)
    decision: str = Field(pattern="^(approve|reject)$")
    parameters_by_id: dict[str, dict] | None = None
