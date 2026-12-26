from pathlib import Path
import os
import sys
from dotenv import load_dotenv

FROZEN = getattr(sys, 'frozen', False)
ROOT = Path(sys._MEIPASS) if FROZEN else Path(__file__).resolve().parents[2]
DATA_ROOT = (Path(os.environ.get('LOCALAPPDATA', Path.home() / 'AppData' / 'Local')) / 'JARVIS') if FROZEN else ROOT
load_dotenv(DATA_ROOT / ".env", override=False)


def setting(name: str, default: str = "") -> str:
    return os.getenv(name, default)


def local_path(name: str, default: str) -> Path:
    path = (DATA_ROOT / setting(name, default)).resolve()
    if not path.is_relative_to(DATA_ROOT.resolve()):
        raise ValueError("Path must be inside the project")
    return path


def configured(name: str) -> bool:
    return bool(setting(name).strip())
