from functools import lru_cache, partial

import pandas as pd
from sklearn.tree import DecisionTreeRegressor

from lab.check import Task, money, read_data
from lab.notebook import variant
from lab.trained import tree_saw

TITLE = "Дерево выучило ответы"
COLUMNS = ["district", "rooms", "area", "year", "floor", "metro"]


def _parts():
    flats = read_data("flats.csv")
    return flats[flats.month <= 10], flats[flats.month == 11], read_data("hidden/flats.csv")


def _features(table):
    return pd.get_dummies(table[COLUMNS])


def _miss(model, table):
    return float((table.price - model.predict(_features(table))).abs().mean())


@lru_cache
def _best(option, values):
    """Лучшая ошибка среди разумных настроек: на новых квартирах тетради и на скрытых."""
    train, valid, hidden = _parts()
    models = [DecisionTreeRegressor(**{option: value}, random_state=0).fit(_features(train), train.price) for value in values]
    return min(_miss(model, valid) for model in models), min(_miss(model, hidden) for model in models)


def _wrong_school(model, name):
    """Замечание, если дерево училось не на обучающей части."""
    train, valid, _ = _parts()
    if tree_saw(model, train.price):
        return []
    if tree_saw(model, valid.price):
        return [f"Дерево {name} обучено на valid, а по этим же квартирам его проверяют. Учить нужно на train."]
    return [f"Дерево {name} обучено не на train. Верните строку с fit, как была, и выполните ячейку снова."]


def honest_miss(notebook):
    model, value = notebook["endless"], float(notebook["endless_miss"])
    train, valid, _ = _parts()
    if problems := _wrong_school(model, "endless"):
        return problems
    if model.get_depth() < 20:
        return ["Само дерево менять не нужно: предела у него быть не должно. Меняйте только таблицу, на которой считается ошибка."]
    if abs(value - _miss(model, valid)) <= 1:
        return []
    if abs(value - _miss(model, train)) <= 1:
        return [f"Ошибка {money(value)} посчитана на train, а эти квартиры дерево видело вместе с ценами."]
    if abs(value - float((valid.price - model.predict(_features(valid))).mean())) <= 1:
        return [f"Таблица верная, но {money(value)} — это среднее со знаком: плюсы и минусы погасили друг друга. Нужен размер промаха, его считает average_miss."]
    flats = read_data("flats.csv")
    if any(abs(value - _miss(model, table)) <= 1 for table in (flats[flats.month == 12], flats[flats.month > 10])):
        return [f"Этих квартир дерево тоже не видело, и {money(value)} — честное число. Но медиану мы посчитали на ноябре, а сравнивать их можно только на одних и тех же квартирах. Возьмите valid."]
    if any(abs(value - _miss(model, table)) <= 1 for table in (flats, flats[flats.month <= 11])):
        return [f"Ошибка {money(value)} посчитана и на знакомых квартирах, и на новых сразу. Знакомые портят число: на них дерево почти не ошибается."]
    return [f"Получилось {money(value)}, а на квартирах из valid дерево ошибается на другое число. Какую таблицу вы передали?"]


def _close_to_best(model, best, what):
    train, valid, hidden = _parts()
    best_valid, best_hidden = best
    mine, known = _miss(model, hidden), _miss(model, train)
    # Условие ученик проверяет по valid. Пограничную настройку, которая прошла там или на скрытых квартирах, не отвергаем.
    if _miss(model, valid) <= best_valid * 1.05 or mine <= best_hidden * 1.05:
        return []
    problem = f"{what}: на квартирах, которых нет в тетради, ошибка {money(mine)}, а у лучшей настройки там {money(best_hidden)}."
    if known < mine * 0.8:
        return [problem, f"На знакомых при этом {money(known)}: дерево запоминает квартиры вместо закономерностей."]
    return [problem, f"На знакомых тоже много, {money(known)}: дерево слишком простое."]


def right_depth(notebook):
    depths, tree, curve = list(notebook["depths"]), notebook["tree"], notebook["curve"]
    problems = []
    numbers = [d for d in depths if d is not None]
    if len(set(numbers)) < 6 or min(numbers) > 1 or max(numbers) < 15:
        problems.append(f"В depths нужно не меньше шести разных чисел, среди них 1 и хотя бы одно от 15 и больше. Сейчас там {depths}.")
    elif sorted(curve.index.dropna()) != sorted(numbers):
        problems.append("График построен не по тем глубинам, что в depths. Выполните ячейку ещё раз целиком.")
    if tree.get_params()["max_depth"] is None:
        problems.append("У выбранного дерева нет предела глубины. Впишите в depth число.")
    if school := _wrong_school(tree, "tree"):
        return problems + school
    # Лучшая точка своего графика, но соседних глубин ученик не пробовал: дело не в выборе, а в редких точках.
    train, valid, _ = _parts()
    misses = {d: _miss(DecisionTreeRegressor(max_depth=d, random_state=0).fit(_features(train), train.price), valid) for d in set(numbers)}
    chosen = tree.get_params()["max_depth"]
    if not problems and misses.get(chosen) == min(misses.values()) and _close_to_best(tree, _best("max_depth", (6, 7, 8, 9)), ""):
        smaller, bigger = max((d for d in misses if d < chosen), default=0), min((d for d in misses if d > chosen), default=chosen)
        return [f"На вашем графике глубина {chosen} — самая низкая точка. Но между {smaller} и {bigger} есть глубины, которых вы не пробовали, и там ошибка ещё меньше. Добавьте их в depths и посмотрите снова."]
    return problems + _close_to_best(tree, _best("max_depth", (6, 7, 8, 9)), f"depth = {tree.get_params()['max_depth']}")


def right_leaf(notebook):
    leafy = notebook["leafy"]
    if leafy.get_params()["max_depth"] is not None:
        return ["В этом задании глубину не ограничиваем, меняйте только leaf."]
    if problems := _wrong_school(leafy, "leafy"):
        return problems
    return _close_to_best(leafy, _best("min_samples_leaf", (30, 50, 70, 100)), f"leaf = {leafy.get_params()['min_samples_leaf']}")


def old_houses_curve(notebook):
    curve, sizes = [float(value) for value in notebook["old_curve"]], list(notebook["sizes"])
    train, valid, _ = _parts()
    if len(curve) != len(sizes) or len(sizes) < 3:
        return ["Точек на красной линии должно быть столько же, сколько чисел в sizes, и не меньше трёх."]
    models = []
    for size in sizes:
        part = train.sample(size, random_state=0)
        models.append(DecisionTreeRegressor(max_depth=6, random_state=0).fit(_features(part), part.price))

    def same(table):
        return all(abs(value - _miss(model, table)) <= 1 for value, model in zip(curve, models))

    if same(valid[valid.year < 1960]):
        return []
    if same(valid):
        return ["Красная линия совпала с чёрной: в houses пока все дома."]
    if same(valid[valid.year <= 1960]):
        return ["В houses попали дома 1960 года, а старые построены раньше."]
    if same(valid[valid.year >= 1960]) or same(valid[valid.year > 1960]):
        return ["На красной линии новые дома, а нужны старые."]
    if same(train[train.year < 1960]):
        return ["Старые дома верные, но взяты из train. Нужны новые квартиры, таблица valid."]
    return [f"Последняя точка красной линии — {money(curve[-1])}. Промах дерева в старых домах из valid другой."]


_cell = partial(variant, "1-2")

TASKS = [
    Task(
        honest_miss,
        right=[_cell(1, ("average_miss(endless, valid)", "(valid.price - endless.predict(features(valid))).abs().mean()"))],
        wrong=[
            _cell(1, ("(endless, valid)", "(endless, train)")), _cell(1, ("(endless, valid)", "(endless, flats)")), _cell(1, ("(endless, valid)", "(endless, train[train.month == 10])")),
            _cell(1, ("DecisionTreeRegressor(", "DecisionTreeRegressor(max_depth=6, ")), _cell(1, ("(endless, valid)", "(endless, flats[flats.month == 12])")),
            _cell(1, ("average_miss(endless, valid)", "(valid.price - endless.predict(features(valid))).mean()")),
        ],
    ),
    Task(
        right_depth,
        right=[
            _cell(2, ("depth = 6 ", "depth = 7 ")), _cell(2, ("depth = 6 ", "depth = 8 ")), _cell(2, ("depth = 6 ", "depth = 9 ")),
            _cell(2, ("[1, 2, 3, 4, 6, 8, 10, 12, 15, 20]", "range(1, 16)")), _cell(2, ("15, 20]", "15, None]")),
        ],
        wrong=[
            _cell(2, ("depth = 6 ", "depth = 1 ")), _cell(2, ("depth = 6 ", "depth = 4 ")), _cell(2, ("depth = 6 ", "depth = 20 ")), _cell(2, ("depth = 6 ", "depth = 12 ")),
            _cell(2, ("depth = 6 ", "depth = None ")), _cell(2, ("[1, 2, 3, 4, 6, 8, 10, 12, 15, 20]", "[1, 3, 5, 10, 15, 20]"), ("depth = 6 ", "depth = 10 ")), _cell(2, ("max_depth=depth, random_state=0).fit(features(train), train.price)", "max_depth=depth, random_state=0).fit(features(valid), valid.price)")), _cell(2, ("[1, 2, 3, 4, 6, 8, 10, 12, 15, 20]", "[1, 2, 3]")), _cell(2, ("[1, 2, 3, 4, 6, 8, 10, 12, 15, 20]", "[1, 2, 3, 4, 5, 6]")), _cell(2, ("[1, 2, 3, 4, 6, 8, 10, 12, 15, 20]", "[2, 4, 6, 8, 10, 15]")),
        ],
    ),
    Task(
        right_leaf,
        right=[_cell(3, ("leaf = 50 ", f"leaf = {leaf} ")) for leaf in (20, 30, 100, 200)],
        wrong=[
            _cell(3, ("leaf = 50 ", "leaf = 1 ")), _cell(3, ("fit(features(train), train.price)", "fit(features(valid), valid.price)")), _cell(3, ("fit(features(train), train.price)", "fit(features(flats), flats.price)")), _cell(3, ("leaf = 50 ", "leaf = 5 ")), _cell(3, ("leaf = 50 ", "leaf = 500 ")), _cell(3, ("leaf = 50 ", "leaf = 5000 ")),
            _cell(3, ("leaf = 50 ", "leaf = 1 "), ("min_samples_leaf=leaf", "min_samples_leaf=leaf, max_depth=6")),
        ],
    ),
    Task(
        old_houses_curve,
        right=[_cell(4, ("valid[valid.year < 1960]", 'valid.query("year <= 1959")'))],
        wrong=[
            _cell(4, ("valid[valid.year < 1960]", "valid")), _cell(4, ("valid[valid.year < 1960]", "valid[valid.year <= 1960]")), _cell(4, ("valid[valid.year < 1960]", "valid[valid.year >= 1960]")),
            _cell(4, ("valid[valid.year < 1960]", "train[train.year < 1960]")), _cell(4, ("valid[valid.year < 1960]", "flats[flats.year < 1960]")),
        ],
    ),
]
