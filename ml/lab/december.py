"""Тестовый месяц: открывается после решения и считает, сколько разных моделей на нём уже попробовали."""
import hashlib
import json
import os

from . import check as checker
from .world import WORKSPACE

NOTES = WORKSPACE / ".december.json"


def _remember(guess):
    """Одна и та же модель, запущенная снова, второй раз не считается: вреда от этого нет."""
    mark = hashlib.sha256(",".join(f"{value:.0f}" for value in guess).encode()).hexdigest()[:12]
    seen = _seen()
    if mark not in seen:
        seen.append(mark)
        # Команда lab check и самопроверка выполняют тетрадь сами, человек этих чисел не видит.
        if checker._substitute is None and "LAB_CHECK" not in os.environ:
            NOTES.write_text(json.dumps(seen), encoding="utf-8")
    return len(seen)


def _seen():
    try:
        return json.loads(NOTES.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []


def open_test(advise):
    """Квартиры двенадцатого месяца и ответ advise на каждую, в столбце guess. Пока решения нет, таблица пустая."""
    rentals = checker.read_data("rentals.csv")
    december = rentals[rentals.month == 12]
    if not checker.solved(3) and not _seen():
        print("Декабрь пока закрыт, таблица пустая. Он откроется, когда check(3) выше ответит «Верно».")
        return december.head(0).assign(guess=0.0)
    december = december.assign(guess=advise(december.copy()))
    count = _remember(december.guess)
    print(f"Разных моделей, проверенных на декабре: {count}." + (" Чем их больше, тем меньше верьте последнему числу." if count > 1 else ""))
    return december
