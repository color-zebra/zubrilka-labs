"""Для авторов: эталоны и другие верные решения проходят, неверные нет, следы прошлой попытки не мешают."""
import contextlib
import io
import multiprocessing
import os
from concurrent.futures import ProcessPoolExecutor

import nbformat

from . import check as checker
from . import notebook
from .world import LESSONS


# Сколько проб идёт одновременно на все задания сразу.
_places = None


def _share(places):
    global _places
    _places = places


def _run(code, variables):
    """Выполняет ячейку. Возвращает текст ошибки или None."""
    checker._substitute = variables
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            exec(compile(code, "cell", "exec"), variables)
        return None
    except Exception as error:
        return f"{type(error).__name__}: {error}"
    finally:
        import matplotlib.pyplot as plt

        plt.close("all")


def _attempt(cell, number, code, variables):
    """Замечания проверки на такой код. Упавшая ячейка — тоже «не прошло»."""
    checker.results.pop(number, None)
    error = _run(notebook.with_solution(cell, code) if code is not None else cell.source, variables)
    if error:
        return [f"ячейка упала: {error}"]
    return checker.results.get(number, ["проверка не ответила"])


def _replay(cells, solutions):
    """Окружение перед ячейкой: всё выше выполнено с эталонами."""
    variables = {"__name__": "__main__"}
    for cell in cells:
        number = notebook.task_number(cell)
        error = _run(notebook.with_solution(cell, solutions[number]) if number else cell.source, variables)
        if error:
            raise RuntimeError(f"ячейка «{cell.source.splitlines()[0]}» упала: {error}")
    return variables


def _test_task(args):
    lesson, number, repeats = args
    import matplotlib

    matplotlib.use("Agg")
    os.chdir(notebook.WORKSPACE)
    tasks = checker.load_lesson(lesson).TASKS
    cells = [cell for cell in notebook.build(LESSONS / lesson / "lesson.py").cells if cell.cell_type == "code"]
    solutions = {n: notebook.solution_path(lesson, n).read_text(encoding="utf-8") for n in range(1, len(tasks) + 1)}
    index = next(i for i, cell in enumerate(cells) if notebook.task_number(cell) == number)
    task, cell, failures = tasks[number - 1], cells[index], []

    # Всё до задания выполняем один раз, а каждую пробу — в отдельной копии процесса: одна не портит данные другой.
    variables = _replay(cells[:index], solutions)

    def attempts(codes, pipe):
        try:
            for code in codes:
                problems = _attempt(cell, number, code, variables)
        except BaseException as error:
            problems = [f"проба сорвалась: {error}"]
        finally:
            _places.release()
        pipe.send(problems)

    started = []

    def expect(name, passes, *codes, shown=None):
        receiver, sender = multiprocessing.Pipe(duplex=False)
        _places.acquire()
        process = multiprocessing.get_context("fork").Process(target=attempts, args=(codes, sender))
        process.start()
        sender.close()
        started.append((name, passes, shown, receiver, process))

    for _ in range(repeats):
        good = solutions[number]
        expect("нетронутая ячейка", False, None, shown="(начало урока)")
        expect("эталон", True, good)
        expect("эталон, проверенный дважды подряд,", True, good, good)
        for i, code in enumerate(task.right, 1):
            expect(f"другое верное решение {i}", True, code)
        for i, code in enumerate(task.wrong, 1):
            expect(f"неверное решение {i}", False, code, shown=_changed(code, good))
            expect(f"эталон сразу после неверного решения {i}", True, code, good)
    messages = []
    for name, passes, shown, receiver, process in started:
        problems = receiver.recv()
        process.join()
        if passes and problems:
            failures.append(f"{lesson}, задание {number}: {name} не проходит: {' '.join(problems)}")
        if not passes and not problems:
            failures.append(f"{lesson}, задание {number}: {name} проходит, а не должно")
        if shown:
            messages.append((shown, problems))
    return lesson, number, len(started), failures, messages


def _test_whole(lesson):
    """Тетрадь с эталонами в настоящем чистом ядре: выполняется целиком и проходит все проверки."""
    count = len(checker.load_lesson(lesson).TASKS)
    book = notebook.build(LESSONS / lesson / "lesson.py")
    _, start_errors = notebook.run(book)
    failures = [f"{lesson}: нетронутая тетрадь остановилась в ячейке «{error['first_line']}»: {error['text']}" for error in start_errors]
    for cell in book.cells:
        number = notebook.task_number(cell)
        if number:
            cell.source = notebook.with_solution(cell, notebook.solution_path(lesson, number).read_text(encoding="utf-8"))
    answers, errors = notebook.run(book)
    failures += [f"{lesson}: тетрадь с эталонами остановилась в ячейке «{error['first_line']}»: {error['text']}" for error in errors]
    failures += [f"{lesson}: в целой тетради не прошло задание {n}: {answers.get(n, 'нет ответа')}" for n in range(1, count + 1) if answers.get(n) != []]

    # Ученик дошёл до конца и вернулся: ячейка задания должна пройти ещё раз, а нетронутая — не упасть.
    book.cells += [nbformat.v4.new_code_cell(cell.source) for cell in book.cells if notebook.task_number(cell)]
    answers, errors = notebook.run(book)
    failures += [f"{lesson}: при возврате к заданию из конца тетради остановилась ячейка «{error['first_line']}»: {error['text']}" for error in errors]
    failures += [f"{lesson}: при возврате из конца тетради не прошло задание {n}: {answers.get(n, 'нет ответа')}" for n in range(1, count + 1) if answers.get(n) != []]
    start = [cell for cell in notebook.build(LESSONS / lesson / "lesson.py").cells if notebook.task_number(cell)]
    _, errors = notebook.run({**book, "cells": book.cells[:-count] + start})
    failures += [f"{lesson}: нетронутая ячейка упала после всей тетради «{error['first_line']}»: {error['text']}" for error in errors]
    return lesson, 0, 4, failures, []


def _changed(code, solution):
    """Только строки, которых нет в эталоне: остальное в журнале лишнее."""
    known = set(solution.splitlines())
    return "\n".join(line for line in code.strip().splitlines() if line not in known) or "(часть эталона)"


def selftest(lessons, repeats):
    jobs = [(lesson, number, repeats) for lesson in lessons for number in range(1, len(checker.load_lesson(lesson).TASKS) + 1)]
    total, failures = 0, []
    cores = os.cpu_count() or 1
    places = multiprocessing.get_context("fork").Semaphore(max(2, cores - 2))
    with ProcessPoolExecutor(max_workers=min(6, cores), mp_context=multiprocessing.get_context("fork"), initializer=_share, initargs=(places,)) as pool:
        tasks, whole = pool.map(_test_task, jobs), pool.map(_test_whole, lessons)
        for lesson, number, count, bad, messages in [*whole, *tasks]:
            total += count
            failures += bad
            print(f"{lesson}{f', задание {number}' if number else ', тетрадь целиком'}: проб {count}, {'не прошло ' + str(len(bad)) if bad else 'всё как надо'}")
            if os.environ.get("LAB_VERBOSE"):
                for code, problems in messages:
                    print("    " + code.replace("\n", "\n    ") + f"\n        → {' '.join(problems)}")
    print("\n".join(["", *failures, f"Проб: {total}, не так: {len(failures)}."]))
    return not failures
