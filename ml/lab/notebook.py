"""Тетрадь: из текста урока в .ipynb и прогон сверху вниз в чистом ядре."""
import json
import os
import platform
import re
import shutil

import jupytext
import nbformat

from .world import LESSONS, WORKSPACE, Stop

# Ровно то, что Jupyter сам записал бы при открытии. Иначе он сразу считает тетрадь изменённой и не даёт спокойно закрыть вкладку.
KERNEL = {
    "kernelspec": {"display_name": "Python 3 (ipykernel)", "language": "python", "name": "python3"},
    "language_info": {
        "codemirror_mode": {"name": "ipython", "version": 3}, "file_extension": ".py", "mimetype": "text/x-python", "name": "python",
        "nbconvert_exporter": "python", "pygments_lexer": "ipython3", "version": platform.python_version(),
    },
}
TASK_CELL = re.compile(r"\A# Задание (\d+)\..*\n", re.MULTILINE)
CHECK_LINE = re.compile(r"\n+check\((\d+)\)\s*\Z")


def build(source):
    """Тетрадь из текста с ячейками «# %%»."""
    notebook = jupytext.read(source)
    notebook.metadata = nbformat.from_dict(KERNEL)
    for index, cell in enumerate(notebook.cells):
        cell.id = f"cell-{index + 1}"
        cell.metadata = nbformat.from_dict({})
    return notebook


def task_number(cell):
    """Номер задания, если это ячейка задания."""
    found = TASK_CELL.match(cell.source) if cell.cell_type == "code" else None
    return int(found[1]) if found else None


def with_solution(cell, code):
    """Ячейка задания, в которой между заголовком и проверкой стоит другой код."""
    head = TASK_CELL.match(cell.source)[0]
    number = task_number(cell)
    if not CHECK_LINE.search(cell.source):
        raise Stop(f"В ячейке задания {number} нет строки check({number}).")
    return f"{head}{code.strip()}\n\ncheck({number})"


def path_of(lesson):
    return WORKSPACE / f"{lesson}.ipynb"


def put(source, path):
    nbformat.write(build(source), path)


def put_aside(path):
    """Копия тетради ученика рядом: «1-1 копия 1», «1-1 копия 2»."""
    number = 1
    while (saved := path.with_name(f"{path.stem} копия {number}.ipynb")).exists():
        number += 1
    shutil.copyfile(path, saved)
    return saved


def run(notebook):
    """Выполняет все ячейки по порядку в новом ядре. Возвращает ответы проверок и ошибки ячеек."""
    from nbclient import NotebookClient
    from nbclient.exceptions import CellTimeoutError, DeadKernelError

    os.environ["LAB_CHECK"] = "1"  # ядро получит эту переменную и не станет записывать, что декабрь открывали
    notebook = nbformat.from_dict(notebook)
    notebook.cells.append(nbformat.v4.new_code_cell("import json as _json, lab as _lab; print(_json.dumps(_lab.results))"))
    client = NotebookClient(notebook, timeout=180, allow_errors=True, kernel_name="python3", extra_arguments=["--log-level=ERROR"], resources={"metadata": {"path": str(WORKSPACE)}})
    try:
        client.execute()
    except CellTimeoutError:
        raise Stop("Одна из ячеек работает дольше трёх минут. Нет ли в тетради бесконечного цикла?") from None
    except DeadKernelError:
        raise Stop("Python в тетради неожиданно завершился. Скорее всего, не хватило памяти.") from None
    errors = []
    code_cells = [cell for cell in notebook.cells if cell.cell_type == "code"]
    for cell in code_cells[:-1]:
        for output in cell.outputs:
            if output.output_type == "error":
                errors.append({"task": task_number(cell), "first_line": next((line for line in cell.source.splitlines() if line.strip()), ""), "text": f"{output.ename}: {output.evalue}"})
    last = "".join(output.get("text", "") for output in code_cells[-1].outputs)
    answers = {int(number): problems for number, problems in json.loads(last.strip().splitlines()[-1]).items()} if last.strip().startswith("{") else {}
    return answers, errors


def solution_path(lesson, number):
    return LESSONS / lesson / "solutions" / f"{number}.py"


def variant(lesson, number, *changes):
    """Эталон с другими кусками: так короче записывать верные и неверные решения для самопроверки."""
    code = solution_path(lesson, number).read_text(encoding="utf-8")
    for old, new in changes:
        if old not in code:
            raise ValueError(f"{lesson}, эталон {number}: нет куска {old}")
        code = code.replace(old, new)
    return code
