"""Команда лаборатории: docker compose run --rm lab <команда> [урок] [задание]"""
import os
import signal
import sys
import time

from .world import ROOT, WORKSPACE, Stop, become_owner, lesson_names

HELP = """Команды лаборатории (перед каждой — docker compose run --rm lab):

  start 1-2        положить тетрадь урока 1-2 в папку workspace; если она там есть, не трогать
  check 1-2        выполнить сохранённую тетрадь с начала и проверить все задания, check 1-2 3 — только третье
  solution 1-2 3   показать решение третьего задания
  reset 1-2        вернуть тетрадь к началу, а вашу сохранить рядом: «1-2 копия 1»

Уроки: {lessons}"""

ADDRESS = "http://localhost:54500/lab/tree"


def get_lesson(value):
    if value in lesson_names():
        return value
    raise Stop(f"{f'Урока «{value}» нет.' if value else 'Назовите урок.'} Есть: {', '.join(lesson_names())}.")


def get_task(tasks, value):
    if value and value.isdigit() and 1 <= int(value) <= len(tasks):
        return int(value)
    raise Stop(f"Назовите номер задания: от 1 до {len(tasks)}.")


def start(lesson):
    from . import notebook
    from .check import load_lesson

    path = notebook.path_of(lesson)
    existed = path.exists()
    if not existed:
        notebook.put(ROOT / "lessons" / lesson / "lesson.py", path)
    # Шпаргалка по Python нужна во всех уроках, поэтому лежит рядом с первого дня.
    cheatsheet = WORKSPACE / "python.ipynb"
    if not cheatsheet.exists():
        notebook.put(ROOT / "lessons" / "python.py", cheatsheet)
    print(f"Урок {lesson} «{load_lesson(lesson).TITLE}» готов.")
    if existed:
        print(f"Тетрадь у вас уже была, в ней ничего не изменилось. Начать заново: lab reset {lesson}")
    print(f"Откройте в браузере: {ADDRESS}/{lesson}.ipynb")


def reset(lesson):
    from . import notebook

    path = notebook.path_of(lesson)
    if path.exists():
        print(f"Ваша тетрадь сохранена: workspace/{notebook.put_aside(path).name}")
    if lesson == "1-3":
        # Урок начинают заново — и счёт моделей на тестовом месяце тоже.
        (WORKSPACE / ".december.json").unlink(missing_ok=True)
    notebook.put(ROOT / "lessons" / lesson / "lesson.py", path)
    print(f"Тетрадь урока {lesson} снова в начале. Открыта в браузере? Закройте вкладку без сохранения и откройте заново: {ADDRESS}/{lesson}.ipynb")


def ago(seconds):
    minutes = int(seconds // 60)
    if minutes < 1:
        return "меньше минуты назад"
    return f"{minutes} мин назад" if minutes < 120 else f"{minutes // 60} ч назад"


def check(lesson, task):
    import nbformat

    from . import notebook
    from .check import load_lesson

    tasks = load_lesson(lesson).TASKS
    numbers = [get_task(tasks, task)] if task else list(range(1, len(tasks) + 1))
    path = notebook.path_of(lesson)
    if not path.exists():
        raise Stop(f"Тетради ещё нет. Сначала: lab start {lesson}")
    try:
        content = nbformat.read(path, 4)
    except Exception:
        raise Stop(f"Файл workspace/{path.name} не читается как тетрадь. Вернуть её к началу, сохранив этот файл: lab reset {lesson}") from None
    print(f"Выполняю тетрадь {path.name} с начала. Сохранена {ago(time.time() - path.stat().st_mtime)}.\n")
    answers, errors = notebook.run(content)
    solved = 0
    for number in numbers:
        failed = next((error for error in errors if error["task"] == number), None)
        if failed:
            print(f"{number}. Пока нет.\n   Ячейка задания остановилась с ошибкой: {failed['text']}")
        elif number not in answers:
            print(f"{number}. Пока нет.\n   В тетради не выполнилась строка check({number}). Верните её в конец ячейки задания.")
        elif answers[number]:
            print(f"{number}. Пока нет.\n" + "\n".join(f"   {line}" for line in answers[number]))
        else:
            solved += 1
            print(f"{number}. Верно.")
    others = [error for error in errors if error["task"] is None]
    if others:
        print("\nКроме заданий, есть ячейки, которые остановились с ошибкой. Числа под ними остались от прошлых запусков:")
        for error in others:
            print(f"   «{error['first_line']}» — {error['text']}")
    if len(numbers) > 1:
        print(f"\nРешено {solved} из {len(numbers)}.")
    return solved == len(numbers) and not others


def serve():
    token = os.environ.get("LAB_TOKEN", "")
    os.execvp("jupyter", [
        "jupyter", "lab", "--no-browser", "--ip=0.0.0.0", "--port=8888", f"--ServerApp.root_dir={WORKSPACE}", "--allow-root",
        # Без токена защищают три вещи: порт только на этом компьютере, проверка имени хоста и отказ запросам с чужих сайтов.
        f"--IdentityProvider.token={token}", "--ServerApp.allow_remote_access=False", "--ServerApp.local_hostnames=['localhost','127.0.0.1']",
        # Выключать сервер из браузера незачем: для этого есть docker compose stop.
        "--ServerApp.quit_button=False", "--LabApp.extension_manager=readonly", "--ServerApp.log_level=WARN",
    ])


def main(command=None, first=None, second=None, *_):
    if command == "serve":
        serve()
    elif command == "start":
        start(get_lesson(first))
    elif command == "reset":
        reset(get_lesson(first))
    elif command == "check":
        return check(get_lesson(first), second)
    elif command == "solution":
        from . import notebook
        from .check import load_lesson

        lesson = get_lesson(first)
        print(notebook.solution_path(lesson, get_task(load_lesson(lesson).TASKS, second)).read_text(encoding="utf-8").strip())
    elif command == "selftest":
        from .selftest import selftest

        return selftest([get_lesson(first)] if first else lesson_names(), int(second or 1))
    else:
        if command and command != "help":
            print(f"Команды «{command}» нет.\n")
        print(HELP.format(lessons=", ".join(lesson_names())))
    return True


if __name__ == "__main__":
    signal.signal(signal.SIGINT, lambda *_: sys.exit(130))
    become_owner()
    try:
        sys.exit(0 if main(*sys.argv[1:]) is not False else 1)
    except Stop as stop:
        print(stop)
        sys.exit(1)
