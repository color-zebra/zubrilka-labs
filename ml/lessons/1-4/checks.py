from functools import partial

import pandas as pd

from lab.check import Task
from lab.listings import _read
from lab.notebook import variant
from lab.trained import regression_saw

TITLE = "98 % верных и ни одного пойманного"


def _valid():
    listings = _read("listings.csv")
    return listings[(listings.published_at >= "2027-06-21") & (listings.published_at < "2027-07-01")]


def _columns(caught, marked, total, count):
    """Два столбца, где помечено marked строк из count, мошенников total, а поймано caught."""
    marks = [True] * marked + [False] * (count - marked)
    fraud = [True] * caught + [False] * (marked - caught) + [True] * (total - caught) + [False] * (count - marked - total + caught)
    return pd.Series(marks), pd.Series(fraud)


def two_numbers(notebook):
    precision, recall = notebook["precision"], notebook["recall"]
    problems = []
    for caught, marked, total, count in ((96, 240, 120, 6000), (3, 4, 10, 50), (5, 20, 5, 40)):
        columns = _columns(caught, marked, total, count)
        for name, function, right, other in (("precision", precision, caught / marked, caught / total), ("recall", recall, caught / total, caught / marked)):
            value = function(*columns)
            if value is None:
                return [f"{name} ничего не возвращает. Перед ответом нужен return."]
            if value != value:
                problems.append(f"{name} вернула nan, «не число». Так pandas отвечает, когда ноль делят на ноль.")
                continue
            if abs(value - right) < 0.001 or abs(value - right * 100) < 0.1:
                if value > 1:
                    problems.append(f"{name} вернула {value:.0f}: это проценты. Нужна доля от 0 до 1.")
                continue
            hint = " Это другое из двух чисел: делители перепутаны." if abs(value - other) < 0.001 else " Это само число пойманных, его ещё не поделили." if value == caught else " Поделено на все объявления таблицы, а не на нужную их часть." if abs(value - caught / count) < 0.001 else ""
            problems.append(f"Проверка взяла свою таблицу: помечено {marked}, мошенников всего {total}, поймано {caught}. {name} вернула {value:.3g}, а должна {right:.3g}.{hint}")
        if problems:
            return problems
    empty = precision(*_columns(0, 0, 5, 40))
    if empty != empty:
        return ["Когда не помечен никто, precision вернула nan, «не число»: ноль поделили на ноль. Проверьте этот случай до деления и верните 0."]
    if empty is None or empty != 0:
        return [f"Когда не помечен никто, precision вернула {empty}, а нужен 0. Проверьте этот случай до деления."]
    zero = recall(*_columns(0, 0, 5, 40))
    return [] if zero == 0 else [f"Когда не помечен никто, recall вернула {zero}, а должна 0: никого не поймали."]


def _wrong_school(model, features, name):
    """Замечание, если модель училась не на обучающей части."""
    listings = _read("listings.csv")
    if regression_saw(model, listings[listings.published_at < "2027-06-21"][features]):
        return []
    if regression_saw(model, _valid()[features]):
        return [f"Модель {name} обучена на valid, а по этой части выбирают порог. Учить нужно на train."]
    return [f"Модель {name} обучена не на train с признаками FEATURES. Верните строку с fit, как была, и выполните ячейку снова."]


def three_features(notebook):
    features, model = list(notebook["FEATURES"]), notebook["model"]
    if "fraud" in features:
        return ["Среди признаков стоит fraud, а это сам ответ. У нового объявления его ещё нет."]
    if "id" in features:
        return ["Среди признаков номер объявления. Он всё время растёт, и у завтрашних объявлений будет такой, какого модель не видела: со временем она пометит всех подряд."]
    hidden = _read("hidden/listings.csv")
    chance = pd.Series(model.predict_proba(hidden[features])[:, 1], index=hidden.index)
    caught = hidden.assign(chance=chance).sort_values("chance").groupby("month").tail(240).fraud.sum() / hidden.month.nunique()
    missing = [words for name, words in (("cheap", "насколько цена ниже обычной (cheap)"), ("account_days", "возраст аккаунта (account_days)"), ("photos", "число фотографий (photos)")) if name not in features]
    if missing:
        return [f"Не хватает признака: {', '.join(missing)}. Проверка взяла другие месяцы, которых в тетради нет: среди 240 самых подозрительных там в среднем {caught:.0f} мошенников из 120."]
    if problems := _wrong_school(model, features, "model"):
        return problems
    return [] if caught >= 51 else [f"Обучение верное, но с такими признаками на других месяцах, которых в тетради нет, среди 240 самых подозрительных в среднем {caught:.0f} мошенников, а можно 54. Уберите лишние."]


def _workload(chance, threshold, name):
    if isinstance(threshold, (pd.Series, list)):
        return [f"В {name} должно быть одно число."]
    marked = int((chance >= threshold).sum())
    if 65 <= marked <= 80:
        return []
    if marked > 80:
        return [f"При пороге {threshold:.3g} за десять дней помечено {marked}, а модератор успеет 80. Чем порог выше, тем помеченных меньше."]
    return [f"При пороге {threshold:.3g} за десять дней помечено всего {marked}, модератор успел бы 80. Чем порог ниже, тем помеченных больше."]


def right_threshold(notebook):
    if two_numbers(notebook):
        return ["Сначала закончите задание 1 и выполните его ячейку: пока precision и recall считают не то, таблице порогов верить нельзя."]
    if three_features(notebook):
        return ["Сначала закончите задание 2: порог подбирают к готовой модели."]
    valid = _valid()
    return _workload(notebook["model"].predict_proba(valid[list(notebook["FEATURES"])])[:, 1], notebook["threshold"], "threshold")


def new_threshold(notebook):
    if three_features(notebook):
        return ["Сначала закончите задание 2: порог подбирают к готовой модели."]
    strict = notebook["strict"]
    if strict[-1].get_params()["class_weight"] is None:
        return ['У модели strict пропала настройка class_weight="balanced". Меняйте только порог.']
    if problems := _wrong_school(strict, list(notebook["FEATURES"]), "strict"):
        return problems
    return _workload(strict.predict_proba(_valid()[list(notebook["FEATURES"])])[:, 1], notebook["strict_threshold"], "strict_threshold")


v1, v2, v3, v4 = (partial(variant, "1-4", number) for number in (1, 2, 3, 4))
ZERO = "    if marked.sum() == 0:  # ←\n        return 0  # ←\n"
LIST = '["cheap", "account_days", "photos"]'

TASKS = [
    Task(
        two_numbers,
        right=[
            v1((ZERO + "    return caught / marked.sum()", "    return caught / marked.sum() if marked.any() else 0")), v1((ZERO + "    return caught / marked.sum()", "    return caught / max(marked.sum(), 1)")),
            v1(("return caught / fraud.sum()", "return marked[fraud].mean()")),
        ],
        wrong=[
            v1((ZERO, "")), v1(("caught / marked.sum()", "caught / fraud.sum()"), ("return caught / fraud.sum()  # ←\n\n\n# Проба", "return caught / marked.sum()  # ←\n\n\n# Проба")),
            v1(("caught / marked.sum()", "(marked == fraud).mean()")), v1(("return caught / fraud.sum()", "return caught / len(fraud)")), v1(("caught / marked.sum()", "caught / marked.sum() * 100")),
            v1(("caught / marked.sum()", "caught / len(marked)")), v1(("return 0  #", "return 1  #")),
        ],
    ),
    Task(
        three_features,
        right=[
            v2((LIST, '["photos", "account_days", "cheap"]')), v2((LIST, '["cheap", "account_days", "photos", "price"]')), v2((LIST, '["cheap", "account_days", "photos", "price", "typical_price", "rooms", "area"]')),
        ],
        wrong=[
            v2((LIST, '["cheap", "account_days"]')), v2((LIST, '["account_days", "photos"]')), v2((LIST, '["cheap", "account_days", "photos", "fraud"]')), v2((LIST, '["cheap", "account_days", "photos", "id"]')),
            v2((LIST, '["cheap", "price", "photos"]')), v2(("fit(train[FEATURES], train.fraud)", "fit(valid[FEATURES], valid.fraud)")), v2(("fit(train[FEATURES], train.fraud)", "fit(listings[FEATURES], listings.fraud)")), v2((LIST, '["cheap", "account_days", "photos", "district"]')),
        ],
    ),
    Task(
        right_threshold,
        right=[v3(("threshold = 0.1 ", "threshold = 0.105 ")), v3(("threshold = 0.1 ", "threshold = chance.sort_values().iloc[-80] ")), v3(("threshold = 0.1 ", "threshold = chance.nlargest(80).min() "))],
        wrong=[
            v3(("threshold = 0.1 ", "threshold = 0.5 ")), v3(("threshold = 0.1 ", "threshold = 0.2 ")), v3(("threshold = 0.1 ", "threshold = 0.05 ")), v3(("threshold = 0.1 ", "threshold = 0 ")),
            v3(("threshold = 0.1 ", "threshold = pd.Series(model.predict_proba(train[FEATURES])[:, 1]).nlargest(80).min() ")),
        ],
    ),
    Task(
        new_threshold,
        right=[v4(("strict_threshold = 0.85 ", "strict_threshold = 0.86 ")), v4(("strict_threshold = 0.85 ", "strict_threshold = 0.855 ")), v4(("strict_threshold = 0.85 ", "strict_threshold = strict_chance.nlargest(80).min() "))],
        wrong=[
            v4(("strict_threshold = 0.85 ", "strict_threshold = 0.1 ")), v4(("strict_threshold = 0.85 ", "strict_threshold = 0.5 ")), v4(("strict_threshold = 0.85 ", "strict_threshold = 0.95 ")),
            v4(("fit(train[FEATURES], train.fraud)", "fit(valid[FEATURES], valid.fraud)"), ("strict_threshold = 0.85 ", "strict_threshold = strict_chance.nlargest(75).min() ")),
            v4(("strict_threshold = 0.85 ", "strict_threshold = 0.1 "), ('LogisticRegression(class_weight="balanced")', "LogisticRegression()")),
        ],
    ),
]
