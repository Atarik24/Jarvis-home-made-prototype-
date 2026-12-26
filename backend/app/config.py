from pathlib import Path
import os
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env", override=False)


def setting(name: str, default: str = "") -> str:
    return os.getenv(name, default)


def local_path(name: str, default: str) -> Path:
    path = (ROOT / setting(name, default)).resolve()
    if not path.is_relative_to(ROOT):
        raise ValueError("Path must be inside the project")
    return path


def configured(name: str) -> bool:
    return bool(setting(name).strip())
