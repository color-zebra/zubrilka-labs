"""Проверка заданий. Работает и в тетради, и из терминала: код один и тот же."""
import importlib.util
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Callable

import pandas as pd

from .world import DATA, LESSONS, Stop

# Что ответила каждая проверка: номер задания → список замечаний, пустой список — «Верно». Это читает команда lab check.
results: dict[int, list[str]] = {}

# Самопроверка подкладывает сюда свои переменные вместо переменных тетради.
_substitute: dict | None = None


@dataclass
class Task:
    """Задание: check возвращает замечания. right и wrong — другие верные и похожие неверные решения для самопроверки."""

    check: Callable[["Notebook"], list[str] | None]
    right: list[str] = field(default_factory=list)
    wrong: list[str] = field(default_factory=list)


class Missing(Exception):
    """В тетради нет переменной, которую ждёт проверка."""


class Notebook:
    """Переменные тетради ученика. Проверка их только читает."""

    def __init__(self, variables):
        self.variables = variables

    def __getitem__(self, name):
        value = self.variables.get(name)
        if value is None or value is ...:
            raise Missing(name)
        return value


def load_lesson(name):
    spec = importlib.util.spec_from_file_location(f"checks_{name.replace('-', '_')}", LESSONS / name / "checks.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@lru_cache
def _read(name):
    return pd.read_csv(DATA / name)


def read_data(name):
    """Чистая копия таблицы с диска: что ученик сделал со своей, проверке не мешает."""
    return _read(name).copy()


def money(value):
    return f"{value:,.0f}".replace(",", " ") + " ₽"


def _find_problems(task, variables):
    try:
        return task.check(Notebook(variables)) or []
    except Missing as missing:
        name = missing.args[0]
        if name in variables:
            return [f"В переменной {name} пока ничего нет: на её месте многоточие или None."]
        return [f"Проверка не нашла переменную {name}. Выполните все ячейки выше по порядку и попробуйте снова."]
    except Exception as error:  # Ошибка чаще всего в функции ученика: показываем её последнюю строку, а не нашу внутреннюю кухню.
        return [f"Проверка не смогла закончить: {type(error).__name__}: {error}"]


def solved(number):
    """Ответила ли check(number) «Верно» в этой тетради. Тестовые данные открываются только после решения."""
    return results.get(number) == []


def checks_for(lesson):
    """check = checks_for("1-2"), дальше check(1) проверяет первое задание по переменным этой тетради."""
    tasks = load_lesson(lesson).TASKS

    def check(number):
        if number not in range(1, len(tasks) + 1):
            raise Stop(f"Задания {number} в уроке нет: есть от 1 до {len(tasks)}.")
        if _substitute is not None:
            variables = _substitute
        else:
            from IPython import get_ipython

            variables = get_ipython().user_ns
        problems = _find_problems(tasks[number - 1], variables)
        results[number] = problems
        print(f"{number}. Пока нет.\n" + "\n".join(f"   {line}" for line in problems) if problems else f"{number}. Верно.")

    return check
