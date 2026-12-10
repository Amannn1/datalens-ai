# Local filesystem storage with path-containment and checksum protection.

import hashlib
import os
import uuid
from pathlib import Path

from app.core.config import BACKEND_DIR, get_settings


class LocalStorage:
    def __init__(self, root: str | None = None) -> None:
        # Resolve relative paths under the backend and create the storage root lazily.
        settings = get_settings()
        configured_root = Path(root or settings.upload_dir)
        if not configured_root.is_absolute():
            configured_root = BACKEND_DIR / configured_root
        self.root = configured_root.resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def save_upload(self, user_id: str, dataset_id: str, filename: str, content: bytes) -> tuple[str, str]:
        # Preserve the original upload under an opaque filename and return its checksum.
        directory = self.root / "users" / user_id / "datasets" / dataset_id / "original"
        directory.mkdir(parents=True, exist_ok=True)
        safe_name = f"{uuid.uuid4().hex}{Path(filename).suffix.lower()}"
        path = directory / safe_name
        path.write_bytes(content)
        checksum = hashlib.sha256(content).hexdigest()
        return str(path.relative_to(self.root)).replace("\\", "/"), checksum

    def save_version(self, user_id: str, dataset_id: str, filename: str, content: bytes) -> tuple[str, str]:
        # Store each derived version separately so the original file remains immutable.
        directory = self.root / "users" / user_id / "datasets" / dataset_id / "versions"
        directory.mkdir(parents=True, exist_ok=True)
        safe_name = f"{uuid.uuid4().hex}-{filename}"
        safe_name = os.path.basename(safe_name)
        path = directory / safe_name
        path.write_bytes(content)
        return str(path.relative_to(self.root)).replace("\\", "/"), hashlib.sha256(content).hexdigest()

    def save_report(self, user_id: str, dataset_id: str, filename: str, content: bytes) -> str:
        # Place generated reports in the same user/dataset boundary as source files.
        directory = self.root / "users" / user_id / "datasets" / dataset_id / "reports"
        directory.mkdir(parents=True, exist_ok=True)
        path = directory / f"{uuid.uuid4().hex}-{filename}"
        path.write_bytes(content)
        return str(path.relative_to(self.root)).replace("\\", "/")

    def resolve(self, storage_key: str) -> Path:
        # Reject traversal attempts and missing files before any caller reads them.
        path = (self.root / storage_key).resolve()
        if self.root not in path.parents:
            raise ValueError("Storage path escapes configured root")
        if not path.is_file():
            raise FileNotFoundError(storage_key)
        return path
