from functools import lru_cache, partial

import pandas as pd
from sklearn.tree import DecisionTreeRegressor

from lab.check import Task, money, read_data
from lab.notebook import variant

TITLE = "Модель только для старых домов"
KEYS = ["district", "rooms"]


def _features(table):
    return pd.get_dummies(table[["district", "rooms", "area", "year", "floor", "metro"]])


@lru_cache
def _models():
    rentals = read_data("rentals.csv")
    train = rentals[rentals.month <= 10]
    return train.groupby(KEYS).price.median().rename("hint"), DecisionTreeRegressor(max_depth=6, random_state=0).fit(_features(train), train.price)


def _fresh(month):
    rentals = read_data("rentals.csv")
    table = rentals[rentals.month == month]
    return table, table[~table.id.isin(rentals[rentals.month <= 10].id)]


def _compare(table, month, name):
    """Замечания, если в таблице не ровно те квартиры месяца, которых дерево не видело."""
    whole, fresh = _fresh(month)
    if not isinstance(table, pd.DataFrame) or "id" not in table:
        return [f"В {name} должна остаться таблица со всеми столбцами, а не столбец или число."]
    if not set(table.id) <= set(whole.id):
        return [f"В {name} попали квартиры не из {'декабря' if month == 12 else 'ноября'}."]
    familiar = set(whole.id) - set(fresh.id)
    left = len(set(table.id) & familiar)
    if left and not set(table.id) & set(fresh.id):
        return [f"В {name} остались как раз знакомые квартиры, их {left}. Нужны все остальные: условие переворачивает знак ~."]
    if left:
        return [f"В {name} ещё есть квартиры, которые дерево видело в прошлых месяцах, их {left}."]
    if set(table.id) != set(fresh.id):
        return [f"Знакомых квартир в {name} нет, но и новых осталось {len(table)} из {len(fresh)}: убрано лишнее."]
    return []


def no_familiar(notebook):
    return _compare(notebook["valid"], 11, "valid")


def by_group(notebook):
    table = notebook["by_group"]
    if _compare(notebook["valid"], 11, "valid"):
        return ["В valid пока есть знакомые квартиры. Сначала закончите задание 1, затем выполните эту ячейку снова."]
    hints, tree = _models()
    _, fresh = _fresh(11)
    misses = pd.DataFrame({"median": (fresh.price - fresh.join(hints, on=KEYS).hint).abs(), "tree": (fresh.price - tree.predict(_features(fresh))).abs()})
    groups = misses.groupby(fresh.year < 1960)
    if isinstance(table, pd.Series) and {"median", "tree"} <= set(table.index):
        if _same(table, misses.mean()):
            return ["Сейчас в by_group среднее по всем домам сразу. Нужны две строки: отдельно старые дома, отдельно остальные."]
        return ["В by_group одна группа домов, а нужны обе: таблица из двух строк."]
    if isinstance(table, pd.DataFrame) and {"median", "tree"} <= set(table.index):
        return ["Таблица повёрнута: median и tree стали строками. Нужно, чтобы они были столбцами, а группы домов строками."]
    if not isinstance(table, pd.DataFrame) or not {"median", "tree"} <= set(table.columns):
        return ["В by_group нужна таблица, в которой есть оба столбца, median и tree."]
    if len(table) != 2:
        return [f"Групп должно быть две, старые дома и остальные, а в таблице строк: {len(table)}."]
    right = groups.mean()
    if _same(table, right):
        # Строки могут идти в любом порядке. Но если они подписаны True и False по столбцу old, подпись должна быть правдой.
        if table.index.name == "old" and set(table.index) == {True, False} and not _same(table[table.index == True], right[right.index == True]):
            return ["Числа верные, а подписи перевёрнуты: в строке old = True стоят промахи домов, которые не старые."]
        return []
    for name, words in (("sum", "сумма промахов"), ("count", "число квартир"), ("median", "середина промахов"), ("max", "самый большой промах")):
        if _same(table, groups.agg(name)):
            return [f"Группы верные, но в таблице {words}, а нужно среднее."]
    return [f"Строк две, но числа не те. В старых домах, до 1960 года, медиана в среднем ошибается на {money(misses['median'][fresh.year < 1960].mean())}, а в таблице такого числа нет. Группы берите из столбца old."]


def _same(mine, right):
    """Те же числа с точностью до рубля, строки в любом порядке."""
    rows = [sorted(zip(table["median"], table["tree"])) if isinstance(table, pd.DataFrame) else [(table["median"], table["tree"])] for table in (mine, right)]
    return all(abs(a - b) <= 1 for ours, theirs in zip(*rows) for a, b in zip(ours, theirs))


def each_his_own(notebook):
    advise = notebook["advise"]
    problems = _advice(advise, read_data("hidden/flats.csv"))
    if problems and not _advice(advise, _fresh(11)[1]):
        return ["На квартирах из valid совет верный, а на других нет. Внутри advise всё берите из table: ей могут дать любую таблицу, не только valid."]
    return problems


def _advice(advise, flats):
    hints, tree = _models()
    answer = advise(flats.copy())
    if answer is None:
        return ["advise ничего не возвращает. Перед ответом нужен return."]
    answer = pd.Series(list(answer), index=flats.index, dtype=float) if len(answer) == len(flats) else None
    if answer is None or answer.isna().any():
        return ["advise должна вернуть число для каждой квартиры таблицы, а сейчас часть квартир осталась без совета."]
    hint, guess = flats.join(hints, on=KEYS).hint, pd.Series(tree.predict(_features(flats)), index=flats.index)
    old = flats.year < 1960

    def is_from(source, rows):
        return (answer[rows] - source[rows]).abs().max() <= 1

    if is_from(guess, old) and is_from(hint, ~old):
        return []
    if is_from(hint, old) and is_from(hint, ~old):
        return ["Совет для всех домов по-прежнему даёт медиана."]
    if is_from(guess, old) and is_from(guess, ~old):
        return ["Совет для всех домов даёт дерево. В остальных домах оно не лучше медианы, а объяснить медиану проще."]
    if is_from(hint, old) and is_from(guess, ~old):
        return ["Наоборот: старым домам достаётся медиана, а новым — дерево. .where оставляет своё значение там, где условие верно."]
    if is_from(guess, flats.year < 1960) and is_from(hint, flats.year > 1960):
        return ["Дому 1960 года советует дерево, а он уже не старый."]
    mine, best = (flats.price - answer).abs(), (flats.price - guess.where(old, hint)).abs()
    return [f"Проверка дала advise свои квартиры, которых в тетради нет. Совет ошибается на них в среднем на {money(mine[old].mean())} в старых домах и на {money(mine[~old].mean())} в остальных. Должно быть {money(best[old].mean())} и {money(best[~old].mean())}."]


def december(notebook):
    if each_his_own(notebook):
        return ["Функция advise пока советует не то. Сначала закончите задание 3."]
    problems = _compare(notebook["fresh"], 12, "fresh")
    if problems:
        return problems
    _, fresh = _fresh(12)
    signed = fresh.price - notebook["advise"](fresh.copy())
    miss = signed.abs()
    old = fresh.year < 1960
    for name, rows, words in (("final_all", fresh.year > 0, "по всем домам"), ("final_old", old, "в старых домах"), ("final_rest", ~old, "в остальных домах")):
        value = notebook[name]
        try:
            value = float(value)
        except (TypeError, ValueError):
            problems.append(f"В {name} должно быть одно число, средний промах {words}.")
            continue
        if abs(value - miss[rows].mean()) <= 1:
            continue
        if name != "final_all" and abs(value - miss[~rows].mean()) <= 1:
            problems.append(f"{name} = {money(value)}: это число других домов, старые и остальные перепутаны.")
        elif abs(value - signed[rows].mean()) <= 1:
            problems.append(f"{name} = {money(value)}: промахи вверх и вниз погасили друг друга. Верните .abs(), она убирает знак.")
        else:
            problems.append(f"{name} = {money(value)}, а средний промах {words} в очищенном декабре другой.")
    return problems


v1, v2, v3, v4 = (partial(variant, "1-3", number) for number in (1, 2, 3, 4))
CLEAN = "raw[~raw.id.isin(train.id)]"
WHERE = "guess.where(table.year < 1960, hint)"

TASKS = [
    Task(
        no_familiar,
        right=[
            v1((CLEAN, "raw[raw.id.isin(train.id) == False]")), v1((CLEAN, 'rentals.drop_duplicates("id").query("month == 11")')),
            "known = set(train.id)\n" + v1((CLEAN, "raw[[flat not in known for flat in raw.id]]")),
        ],
        wrong=[
            v1((CLEAN, "raw[raw.id.isin(train.id)]")), v1((CLEAN, "raw.drop_duplicates()")), v1((CLEAN, 'raw.drop_duplicates("id")')),
            v1((CLEAN, "raw[~raw.price.isin(train.price)]")), v1((CLEAN, "raw[~raw.id.isin(train.id)].head(1000)")), v1((CLEAN, "raw.id[~raw.id.isin(train.id)]")),
            v1((CLEAN, "raw[~raw.id.isin(train[train.month <= 3].id)]")),
        ],
    ),
    Task(
        by_group,
        right=[
            v2(('report.groupby("old")[["median", "tree"]].mean()', 'report.groupby("old").mean()')),
            v2(('report.groupby("old")[["median", "tree"]].mean()', 'pd.DataFrame([report[report.old][["median", "tree"]].mean(), report[~report.old][["median", "tree"]].mean()])')),
            v2(('report.groupby("old")', "report.groupby(valid.year >= 1960)")),
        ],
        wrong=[
            v2(('.groupby("old")[["median", "tree"]].mean()', '.groupby("old")[["median", "tree"]].median()')), v2(('report.groupby("old")', "report.groupby(valid.district)")),
            v2(('report.groupby("old")[["median", "tree"]].mean()', 'report[report.old][["median", "tree"]].mean()')), v2(('report.groupby("old")', "report.groupby(valid.year < 1980)")), v2(('report.groupby("old")', "report.groupby(~report.old)")),
            v2(('[["median", "tree"]].mean()', '[["median", "tree"]].mean().T')), v2(('[["median", "tree"]].mean()', '[["median", "tree"]].sum()')), v2(('[["median", "tree"]].mean()', '[["median", "tree"]].count()')),
            v2(('report.groupby("old")[["median", "tree"]].mean()', 'report.groupby("old").tree.mean()')),
        ],
    ),
    Task(
        each_his_own,
        right=[
            v3((WHERE, "hint.where(table.year >= 1960, guess)")), v3((WHERE, "hint.mask(table.year < 1960, guess)")),
            v3((WHERE, "[g if year < 1960 else h for g, h, year in zip(guess, hint, table.year)]")),
        ],
        wrong=[
            v3((WHERE, "guess")), v3((WHERE, "hint.where(table.year < 1960, guess)")), v3((WHERE, "guess.where(table.year <= 1960, hint)")), v3((WHERE, "(guess + hint) / 2")),
            v3((WHERE, "guess[table.year < 1960]")), v3((WHERE, "guess.where(table.year < 1960)")), v3(("return " + WHERE, WHERE)), v3((WHERE, "guess.where(table.year < 1950, hint)")), v3((WHERE, "guess.where(valid.year < 1960, hint)")),
        ],
    ),
    Task(
        december,
        right=[v4(("final_all = miss.mean()", "final_all = round(miss.mean())"), ("fresh.year >= 1960", "~(fresh.year < 1960)"))],
        wrong=[
            v4(("december[~december.id.isin(train.id)]", "december")), v4(("fresh.year < 1960", "fresh.year > 1960"), ("fresh.year >= 1960", "fresh.year < 1960")),
            v4(("december[~december.id.isin(train.id)]", "december[~december.id.isin(raw.id)]")), v4(("miss[fresh.year < 1960]", "miss")),
            v4(("open_test(advise)", "raw.assign(guess=advise(raw))")), v4((").abs()", ")")), v4(("miss[fresh.year < 1960]", "miss[fresh.year <= 1960]")),
        ],
    ),
]
