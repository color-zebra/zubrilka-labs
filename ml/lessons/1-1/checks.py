import pandas as pd

from lab.check import Task, money, read_data

TITLE = "Тетрадь, таблица и медиана"


def old_houses(notebook):
    old = notebook["old"]
    if not isinstance(old, pd.DataFrame):
        return ["В old должна остаться таблица с квартирами, а сейчас там " + ("столбец. Возьмите строки таблицы: flats[условие]." if isinstance(old, pd.Series) else "что-то другое.")]
    flats = read_data("flats.csv")
    if missing := [name for name in flats.columns if name not in old]:
        return [f"В таблице old не хватает столбцов: {', '.join(missing)}. Отбирать нужно строки, а столбцы оставить все."]
    if len(old) == len(flats):
        return ["В old все 18 000 квартир: условия пока нет."]
    if len(old) and (old.year >= 1960).all():
        return ["Наоборот: в old остались только дома 1960 года и новее. Нужны те, что построены раньше."]
    border = int((old.year == 1960).sum())
    if border:
        return [f"В old попали дома 1960 года, их {border}. По условию они уже не старые."]
    newer = int((old.year > 1960).sum())
    if newer:
        return [f"В old есть дома новее 1960 года, их {newer}."]
    wanted = flats[flats.year < 1960]
    if not len(old):
        return ["В old не попала ни одна квартира. Год постройки лежит в столбце year: его и сравнивайте с 1960."]
    if set(old.id) != set(wanted.id):
        return [f"Все отобранные дома старые, но их {len(old)}, а в таблице старых {len(wanted)}."]


def _hints_table(series):
    """Подсказки в виде {(район, комнаты): цена}, в каком бы порядке ни стояли столбцы."""
    names = list(series.index.names)
    return {tuple(dict(zip(names, key if isinstance(key, tuple) else (key,)))[name] for name in ("district", "rooms")): value for key, value in series.items()}


def similar_price(notebook):
    hints, similar = notebook["hints"], notebook["similar"]
    if not isinstance(hints, pd.Series):
        return ["В hints должен быть один столбец с ценами: .groupby(similar).price и дальше что посчитать."]
    names = [name for name in hints.index.names if name]
    if set(names) != {"district", "rooms"}:
        shown = {"district": "район", "rooms": "комнаты"}
        return [f"Похожих ищем по району и числу комнат, а сейчас группы собраны так: {', '.join(shown.get(name, name) for name in names) or 'без столбцов'}."]
    if [similar] != [names] and list(similar) != names:
        return ["Группы в hints собраны не по тем столбцам, что лежат в similar. Дальше тетрадь берёт столбцы оттуда."]
    if hints.name not in ("price", "hint", None):
        return [f"В hints посчитан столбец {hints.name}, а подсказка — это цена, столбец price."]
    flats = read_data("flats.csv")
    groups = flats[flats.month <= 10].groupby(["district", "rooms"]).price
    mine = _hints_table(hints)

    def same(series):
        return all(abs(mine.get(key, -1) - value) < 1 for key, value in series.items())

    if same(groups.median()):
        return []
    if same(groups.mean()):
        return ["Столбцы верные, но посчитано среднее. Нужна медиана."]
    if same(flats.groupby(["district", "rooms"]).price.median()):
        return ["Медиана посчитана по всему году. Подсказка знает только прошлое, таблицу past."]
    if same(flats[flats.month == 11].groupby(["district", "rooms"]).price.median()):
        return ["Медиана посчитана по таблице new, по тем самым квартирам, на которых подсказку будут проверять. Нужна таблица past."]
    # Показываем группу, где разница самая заметная: в других числа могут и совпасть.
    right = groups.median()
    district, rooms = max(right.index, key=lambda key: float("inf") if key not in mine else abs(mine[key] - right[key]))
    got = money(mine[(district, rooms)]) if (district, rooms) in mine else "пусто"
    return [f"Район {district}, комнат {rooms}: получилось {got}, а медиана похожих в past — {money(right[(district, rooms)])}. Нужна медиана цены по всей таблице past, с января по октябрь."]


def misses(notebook):
    flats = read_data("flats.csv")
    hints = flats[flats.month <= 10].groupby(["district", "rooms"]).price.median().rename("hint")
    new = flats[flats.month == 11].join(hints, on=["district", "rooms"])
    miss = new.price - new.hint
    old = new.year < 1960
    if "hint" not in notebook["new"]:
        return ["В таблице new нет столбца hint. Выполните ячейку над заданием: её добавляет join."]
    theirs = notebook["new"].hint
    if len(theirs) != len(new) or (theirs.sort_index() - new.hint.sort_index()).abs().max() > 1:
        return ["Подсказки в таблице new пока не те. Сначала закончите задание 2, затем снова выполните ячейку под ним."]
    sizes = notebook["miss"]
    if not isinstance(sizes, pd.Series) or len(sizes) != len(new):
        return ["В miss должен быть промах каждой новой квартиры, целый столбец. Среднее считают строками ниже."]
    problems = []
    for name, rows, words in (("miss_old", old, "в старых домах"), ("miss_rest", ~old, "в остальных домах")):
        value = notebook[name]
        try:
            value = float(value)
        except (TypeError, ValueError):
            problems.append(f"В {name} должно быть одно число, средний размер промаха {words}. В конце нужен .mean().")
            continue
        right, signed = miss[rows].abs().mean(), miss[rows].mean()
        if abs(value - right) <= 1:
            continue
        if min(abs(value - signed), abs(value + signed)) <= 1:
            problems.append(f"{name} = {money(value)}: промахи в разные стороны погасили друг друга. Сначала .abs(), потом среднее.")
        elif abs(value - miss[~rows].abs().mean()) <= 1:
            problems.append(f"{name} = {money(value)}: это число других домов, старые и остальные перепутаны местами.")
        elif abs(value - miss.abs().mean()) <= 1:
            problems.append(f"{name} = {money(value)}: это средний промах по всем домам, а нужен только {words}.")
        elif abs(value - miss[rows].abs().median()) <= 1:
            problems.append(f"{name} = {money(value)}: дома отобраны верно, но это медиана промахов. Нужно среднее, .mean().")
        elif abs(value - miss[rows].abs().sum()) <= 1:
            problems.append(f"{name} = {money(value)}: дома отобраны верно, но это сумма промахов. Нужно среднее, .mean().")
        else:
            problems.append(f"{name} = {money(value)}, а средний размер промаха {words} другой. Проверьте, какие дома отобраны (старые построены до 1960 года) и что посчитано (среднее, .mean()).")
    if not problems and (sizes < 0).any():
        return ["Оба средних верные, но в самом miss остались минусы, и общий промах на экране всё ещё обманывает. Уберите знак в строке, где считается miss."]
    return problems


TASKS = [
    Task(
        old_houses,
        right=['old = flats[flats["year"] <= 1959]', 'old = flats.query("year < 1960")', "old = flats.loc[~(flats.year >= 1960)]"],
        wrong=[
            "old = flats[flats.year <= 1960]", "old = flats[flats.year > 1960]", "old = flats[flats.year < 1950]", "old = flats.year < 1960",
            "old = flats[flats.year < 1960].head(100)", "old = flats[1960 > flats.price]", "old = len(flats[flats.year < 1960])",
            "old = flats[flats.year >= 1960]", 'old = flats[flats.year < 1960][["id", "year", "price"]]',
        ],
    ),
    Task(
        similar_price,
        right=[
            'similar = ["rooms", "district"]\nhints = past.groupby(similar)["price"].median()',
            'similar = ["district", "rooms"]\nhints = past.groupby(similar).price.quantile(0.5)',
        ],
        wrong=[
            'similar = ["district", "rooms"]\nhints = past.groupby(similar).price.mean()', 'similar = ["district"]\nhints = past.groupby(similar).price.median()',
            'similar = ["rooms"]\nhints = past.groupby(similar).price.median()', 'similar = ["district", "rooms"]\nhints = flats.groupby(similar).price.median()',
            'similar = ["district", "rooms", "floor"]\nhints = past.groupby(similar).price.median()', 'similar = ["district", "rooms"]\nhints = past.price.median()',
            'similar = ["district", "rooms"]\nhints = past.groupby(similar).area.median()', 'similar = ["district", "rooms"]\nhints = new.groupby(similar).price.median()',
            'similar = ["district", "rooms"]\nhints = past[past.month < 10].groupby(similar).price.median()',
        ],
    ),
    Task(
        misses,
        right=[
            "miss = abs(new.hint - new.price)\nmiss_old = miss[new.year <= 1959].mean()\nmiss_rest = miss[~(new.year < 1960)].mean()",
            "miss = (new.price - new.hint).abs()\nis_old = new.year < 1960\nmiss_old = round(miss[is_old].mean())\nmiss_rest = round(miss[~is_old].mean())",
        ],
        wrong=[
            "miss = new.price - new.hint\nmiss_old = miss[new.year < 1960].mean()\nmiss_rest = miss[new.year >= 1960].mean()",
            "miss = (new.price - new.hint).abs()\nmiss_old = miss[new.year >= 1960].mean()\nmiss_rest = miss[new.year < 1960].mean()",
            "miss = (new.price - new.hint).abs()\nmiss_old = miss.mean()\nmiss_rest = miss.mean()",
            "miss = (new.price - new.hint).abs()\nmiss_old = miss[new.year <= 1960].mean()\nmiss_rest = miss[new.year > 1960].mean()",
            "miss = (new.price - new.hint).abs()\nmiss_old = miss[new.year < 1960]\nmiss_rest = miss[new.year >= 1960]",
            "miss = (new.price - new.hint).abs()\nmiss_old = miss[new.year < 1960].median()\nmiss_rest = miss[new.year >= 1960].median()",
            "miss = (new.price - new.hint).abs()\nmiss_old = miss[new.year < 1960].sum()\nmiss_rest = miss[new.year >= 1960].sum()",
            "miss = new.price - new.hint\nmiss_old = abs(miss[new.year < 1960].mean())\nmiss_rest = abs(miss[new.year >= 1960].mean())",
            "miss = new.price - new.hint\nmiss_old = miss[new.year < 1960].abs().mean()\nmiss_rest = miss[new.year >= 1960].abs().mean()",
            "miss = (new.price - new.hint).abs().mean()\nmiss_old = miss\nmiss_rest = miss",
        ],
    ),
]
