"""Где что лежит и общие мелочи."""
import os
from pathlib import Path

ROOT = Path("/ml")
DATA = ROOT / "data"
LESSONS = ROOT / "lessons"
WORKSPACE = ROOT / "workspace"


class Stop(Exception):
    """Понятная человеку причина, по которой команда не может продолжать."""


def lesson_names():
    return sorted(path.name for path in LESSONS.iterdir() if (path / "lesson.py").exists())


def become_owner():
    """На Linux файлы должны достаться хозяину папки, а не root. На Windows и Mac прав Linux у папки нет, там всё остаётся как есть."""
    owner = WORKSPACE.stat()
    if os.getuid() == 0 and owner.st_uid != 0:
        os.setgroups([])
        os.setgid(owner.st_gid)
        os.setuid(owner.st_uid)
