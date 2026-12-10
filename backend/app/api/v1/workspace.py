# Workspace home metadata and launcher summary endpoint.

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.ai.gemini_service import is_gemini_configured, is_ollama_configured
from app.api.deps import get_optional_current_user
from app.api.v1.auth import user_to_response
from app.core.config import BACKEND_DIR, get_settings
from app.database.session import get_db
from app.models.models import Dataset, GeneratedReport, User

router = APIRouter(prefix="/workspace", tags=["workspace"])

_HOME_MODULES = [
    {
        "id": "chart",
        "title": "Chart Studio",
        "description": "Build interactive Bar, Line, Area, Pie, Scatter, and Histogram visuals and export PNG/CSV.",
    },
    {
        "id": "powerbi_dashboard",
        "title": "Power BI Dashboard",
        "description": "Explore dynamic cross-filtered KPIs, category & date slicers, visuals, and Power BI packs.",
    },
    {
        "id": "analysis_eda",
        "title": "Analysis & EDA",
        "description": "Run numeric stats, correlations, hypothesis tests, predictive models, forecasts, and DuckDB SQL.",
    },
    {
        "id": "reports_export",
        "title": "Reports & Export",
        "description": "Generate 9-section PDFs, 5-sheet Excel workbooks, Power BI packs, and CSV snapshots.",
    },
    {
        "id": "others",
        "title": "Others",
        "description": "Open AI Data Analyst chat, Data Cleaning Studio, Upload & Datasets, and Account controls.",
    },
]


@router.get("/home")
def workspace_home(
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_current_user),
):
    # Provide safe home-screen launcher metadata and optional user workspace metrics.
    settings = get_settings()
    sample_path = BACKEND_DIR / "sample_data" / "sales.csv"

    summary = None
    if user is not None:
        datasets = db.query(Dataset).filter(Dataset.owner_id == user.id).all()
        reports_count = db.query(GeneratedReport).filter(GeneratedReport.owner_id == user.id).count()
        scores = [
            float(ds.profile["data_quality_score"])
            for ds in datasets
            if isinstance(ds.profile, dict) and isinstance(ds.profile.get("data_quality_score"), (int, float))
        ]
        summary = {
            "user": user_to_response(user).model_dump(),
            "dataset_count": len(datasets),
            "total_rows": sum(ds.row_count or 0 for ds in datasets),
            "report_count": reports_count,
            "avg_quality_score": round(sum(scores) / len(scores), 1) if scores else None,
        }

    return {
        "app_name": settings.app_name,
        "sample_available": sample_path.is_file(),
        "ai": {
            "primary_provider": "gemini",
            "fallback_provider": "ollama",
            "gemini_configured": is_gemini_configured(),
            "ollama_configured": is_ollama_configured(),
            "gemini_model": settings.gemini_model,
            "ollama_model": settings.ollama_model,
        },
        "modules": _HOME_MODULES,
        "workspace": summary,
    }
