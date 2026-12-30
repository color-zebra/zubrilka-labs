from functools import partial

import pandas as pd

from lab.check import Task
from lab.listings import _read
from lab.notebook import variant
from lab.trained import regression_saw

TITLE = "Модель подсмотрела ответ"


def _probe():
    """Все случаи условия: никогда, задолго до, в тот же день раньше, в тот же день позже, потом."""
    published = pd.Timestamp("2027-07-10 12:00")
    blocked = [None, "2027-05-01 09:00", "2027-07-10 08:00", "2027-07-10 18:00", "2027-07-15 10:00"]
    return _read("hidden/listings.csv").head(5).assign(published_at=published, phone_blocked_at=pd.to_datetime(blocked))


def at_that_minute(notebook):
    answer = notebook["phone_blocked"](_probe())
    if not hasattr(answer, "__len__") or len(answer) != 5:
        return ["phone_blocked должна вернуть ответ для каждой строки таблицы."]
    never, long_ago, morning, evening, later = (bool(value) if pd.notna(value) else False for value in list(answer))
    if not (long_ago or morning):
        if later or evening:
            return ["Наоборот: функция говорит «да», когда телефон заблокировали после публикации. Нужны те, кого заблокировали до неё."]
        return ["Функция всем отвечает «нет», даже если телефон заблокировали за два месяца до публикации."]
    if later:
        return ["Объявление вышло 10 июля, телефон заблокировали 15 июля, а функция говорит «да». В минуту публикации об этом никто не знал."]
    if evening:
        return ["Объявление вышло 10 июля в 12:00, телефон заблокировали в тот же день в 18:00, а функция говорит «да». Сравнивайте не дни, а точное время."]
    if not morning:
        return ["Объявление вышло 10 июля в 12:00, телефон заблокировали в тот же день в 8:00, то есть раньше, а функция говорит «нет». Время публикации у каждой строки своё, оно в столбце published_at."]
    if never:
        return ["Телефон никогда не блокировали, а функция говорит «да»."]
    if not long_ago:
        return ["Телефон заблокировали за два месяца до публикации, а функция говорит «нет»."]
    return []


def by_district(notebook):
    if at_that_minute(notebook):
        return ["Сначала закончите задание 1 и выполните ячейки под ним: без этого в result старая модель."]
    alarms, result = notebook["alarms"], notebook["result"]
    if isinstance(alarms, dict):
        alarms = pd.Series(alarms)
    if isinstance(alarms, pd.DataFrame) and alarms.shape[1] == 1:
        alarms = alarms.iloc[:, 0]
    if not isinstance(alarms, pd.Series) and hasattr(alarms, "__len__") and len(alarms) == 5:
        return ["Пять чисел есть, но не видно, какое к какому району относится. groupby подписывает их сам."]
    if not isinstance(alarms, pd.Series) or len(alarms) != 5:
        return ["Нужно пять чисел, по одному на район, а сейчас " + (f"их {len(alarms)}." if hasattr(alarms, "__len__") else "одно на всех.")]
    if set(alarms.index) != set(result.district):
        return ["Чисел пять, но подписаны они не районами. Группируйте по столбцу district."]
    groups = {
        "": result[result.fraud == 0].groupby("district").marked.mean(),
        "Посчитана доля среди всех объявлений, вместе с мошенниками. Вопрос только о честных: fraud равен нулю.": result.groupby("district").marked.mean(),
        "Посчитано, сколько мошенников помечено. Нужны честные: fraud равен нулю.": result[result.fraud == 1].groupby("district").marked.mean(),
        "Посчитана доля честных среди помеченных. Нужно наоборот: доля помеченных среди честных.": 1 - result[result.marked].groupby("district").fraud.mean(),
        "Посчитано, сколько честных помечено, а нужна их доля: районы разного размера.": result[result.fraud == 0].groupby("district").marked.sum(),
    }
    for problem, right in groups.items():
        if max((alarms - right).abs()) < 0.0001 or max((alarms - right * 100).abs()) < 0.06:
            return [problem] if problem else []
    return [f"Для Заречного получилось {alarms['Заречный']:.3g}. Возьмите только честных, разложите по районам и посчитайте среднее столбца marked."]


def fairer(notebook):
    if at_that_minute(notebook):
        return ["Сначала закончите задание 1: сейчас модель снова подсматривает телефон."]
    model, threshold, columns, prepare = notebook["fair"], notebook["fair_threshold"], list(notebook["columns"]), notebook["prepare_more"]
    if missing := [name for name in ("cheap", "account_days", "photos", "phone") if name not in columns]:
        return [f"Среди признаков нет: {', '.join(missing)}. По условию четыре признака из COLUMNS остаются, решаете вы только про район."]
    source = notebook["source"]
    if source.published_at.max() >= pd.Timestamp("2027-06-21"):
        return ["В source есть объявления после 20 июня. По последним дням июня learn подбирает порог, а июль — это проверка. Учить на них нельзя: модель увидела бы ответы заранее."]
    if not regression_saw(model, prepare(source)[columns]):
        return ["Модель fair обучена не на source. Верните строку с learn(source, columns, prepare_more) и выполните ячейку снова."]
    listings = _read("listings.csv")
    valid = listings[(listings.published_at >= "2027-06-21") & (listings.published_at < "2027-07-01")]
    marked_valid = int((model.predict_proba(prepare(valid)[columns])[:, 1] >= threshold).sum())
    if not 65 <= marked_valid <= 80:
        return [f"За десять проверочных дней помечено {marked_valid}, а должно быть около 80. Порог подбирает функция learn, оставьте её ответ как есть."]
    hidden = _read("hidden/listings.csv")
    marked = pd.Series(model.predict_proba(prepare(hidden)[columns])[:, 1] >= threshold, index=hidden.index)
    honest, there = hidden.fraud == 0, hidden.district == "Заречный"
    here, rest = marked[honest & there].mean(), marked[honest & ~there].mean()
    if here > rest * 1.5:
        return [f"На четырёх других месяцах в Заречном зря помечают {here:.1%} честных хозяев, а в остальных районах {rest:.1%}. Это чаще в {here / rest:.1f} раза."]
    caught = hidden.fraud[marked].sum() / hidden.month.nunique()
    return [] if caught >= 55 else [f"К Заречному модель больше не придирается, но на четырёх других месяцах ловит в среднем {caught:.0f} мошенников. Нужно не меньше 55."]


v1, v2, v3 = (partial(variant, "1-5", number) for number in (1, 2, 3))
BEFORE = "table.phone_blocked_at < table.published_at"
HONEST = 'result[result.fraud == 0].groupby("district").marked.mean()'
OLD_ONLY, BOTH = ("source = train ", "source = many "), ("columns = COLUMNS ", "columns = COLUMNS + DISTRICTS ")

TASKS = [
    Task(
        at_that_minute,
        right=[v1((BEFORE, "table.published_at > table.phone_blocked_at")), v1((BEFORE, "table.phone_blocked_at.notna() & (table.phone_blocked_at <= table.published_at)")), v1((BEFORE, "(table.published_at - table.phone_blocked_at).dt.total_seconds() > 0"))],
        wrong=[
            v1((BEFORE, "table.phone_blocked_at.notna()")), v1((BEFORE, "table.phone_blocked_at > table.published_at")), v1((BEFORE, "table.phone_blocked_at.dt.normalize() <= table.published_at.dt.normalize()")),
            v1((BEFORE, "table.phone_blocked_at.dt.normalize() < table.published_at.dt.normalize()")), v1((BEFORE, "table.phone_blocked_at.isna()")), v1((BEFORE, "table.fraud * 0")), v1((BEFORE, "~(table.phone_blocked_at > table.published_at)")),
        ],
    ),
    Task(
        by_district,
        right=[v2((HONEST, 'result[result.fraud != 1].groupby("district")["marked"].mean() * 100')), v2((HONEST, 'result.query("fraud == 0").groupby("district")[["marked"]].mean()')), v2((HONEST, "result.marked[result.fraud == 0].groupby(result.district).mean().sort_values()")),
            v2((HONEST, "{name: part[part.fraud == 0].marked.mean() for name, part in result.groupby('district')}")),
        ],
        wrong=[
            v2((HONEST, 'result.groupby("district").marked.mean()')), v2((HONEST, 'result[result.fraud == 1].groupby("district").marked.mean()')), v2((HONEST, '1 - result[result.marked].groupby("district").fraud.mean()')),
            v2((HONEST, 'result[result.fraud == 0].groupby("district").marked.sum()')), v2((HONEST, "result[result.fraud == 0].marked.mean()")), v2((HONEST, 'result[result.fraud == 0].groupby("rooms").marked.mean()')),
            v2((HONEST, 'list(result[result.fraud == 0].groupby("district").marked.mean())')),
        ],
    ),
    Task(
        fairer,
        right=[v3(OLD_ONLY), v3(BOTH), v3(("source = train ", 'source = many[many.district != "Заречный"] '))],
        wrong=[
            v3(OLD_ONLY, BOTH), v3(OLD_ONLY, BOTH, ("fair_threshold = learn(source, columns, prepare_more)", "fair_threshold = learn(source, columns, prepare_more)\nfair_threshold = 0.2")),
            v3(("columns = COLUMNS ", 'columns = ["cheap"] ')), v3(("fair_threshold = learn(source, columns, prepare_more)", "fair_threshold = learn(source, columns, prepare_more)\nfair_threshold = 0.99")),
            v3(("source = train ", "source = old "), BOTH), v3(("source = train ", "source = july ")), v3(("source = train ", "source = listings ")), v3(("source = train ", "source = valid ")),
            v3(("learn(source, columns, prepare_more)", "learn(july, columns, prepare_more)")), v3(("columns = COLUMNS ", 'columns = ["cheap", "account_days", "photos"] ')),
        ],
    ),
]
