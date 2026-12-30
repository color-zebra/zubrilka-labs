from functools import partial

import pandas as pd
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor

from lab.check import Task, money, read_data
from lab.listings import _read
from lab.notebook import variant
from lab.trained import regression_saw, tree_saw

TITLE = "Языковая модель и чужая тетрадь"
OWN = ["cheap", "account_days", "photos", "phone"]


def _full():
    listings = _read("listings.csv")
    listings["phone"] = (listings.phone_blocked_at < listings.published_at).astype(int)
    return listings.merge(read_data("llm/answers.csv"), on="id")


def _month(table, start, end):
    return table[(table.published_at >= start) & (table.published_at < end)]


def joined_by_id(notebook):
    answers = notebook["answers"]
    if not isinstance(answers, pd.DataFrame) or not {"id", "verdict", "prepay", "fraud"} <= set(answers.columns):
        return ["В таблице answers должны быть столбцы объявления и ответы LLM: id, fraud, prepay, verdict."]
    july = _month(_full(), "2027-07-01", "2027-08-01").set_index("id")
    if len(answers) != len(july) or set(answers.id) != set(july.index):
        return [f"В answers {len(answers)} строк, а объявлений в июле {len(july)}. Берите только июль, каждое объявление один раз."]
    wrong = (answers.set_index("id")[["prepay", "verdict"]] != july.loc[answers.id, ["prepay", "verdict"]]).any(axis=1)
    if wrong.any():
        return [f"У {wrong.sum()} объявлений стоит чужой ответ. Например, про объявление {wrong.idxmax()} LLM сказала другое: найдите его в таблице llm. Соединять нужно по столбцу id."]
    return []


def together(notebook):
    model, threshold, columns = notebook["both"], notebook["both_threshold"], list(notebook["columns"])
    if "fraud" in columns:
        return ["Среди признаков стоит fraud, а это сам ответ."]
    if "prepay" not in columns:
        return ["Модель пока не знает, что ответила LLM. Нужен ответ на вопрос «просят ли деньги до встречи»" + (", а взят готовый приговор verdict." if "verdict" in columns else ", это столбец prepay.")]
    if "verdict" in columns:
        return ["Приговор verdict здесь лишний. Строгость LLM меняется от порции к порции, и модель училась бы на этом. Хватит ответа на узкий вопрос, prepay."]
    if missing := [name for name in OWN if name not in columns]:
        return [f"Свои признаки тоже нужны, а пропали: {', '.join(missing)}."]
    full = _full()
    if not regression_saw(model, _month(full, "2027-06-01", "2027-06-21")[columns]):
        for words, start, end in (("июле, а по июлю её и меряют. Она видела ответы заранее", "2027-07-01", "2027-08-01"), ("проверочной части, а по этой части выбирают порог", "2027-06-21", "2027-07-01"), ("всех объявлениях сразу, и на июле, по которому её меряют, тоже", "2027-06-01", "2027-08-01")):
            if regression_saw(model, _month(full, start, end)[columns]):
                return [f"Модель both обучена на {words}. Учить нужно на train."]
        return ["Модель both обучена не на train с признаками columns. Верните строку с fit, как была, и выполните ячейку снова."]
    marked = int((model.predict_proba(_month(full, "2027-06-21", "2027-07-01")[columns])[:, 1] >= threshold).sum())
    if not 65 <= marked <= 80:
        return [f"При пороге {threshold:.4g} за десять проверочных дней помечено {marked}, а нужно от 65 до 80. {'Поднимите' if marked > 80 else 'Опустите'} порог."]
    return []


def _same_tree(model, agents, name):
    """Замечание, если вид дерева не тот, что был у агента."""
    mine, his = model.get_params(), agents.get_params()
    changed = [key for key in his if key != "random_state" and mine.get(key) != his[key]]
    return [f"У дерева {name} другие настройки: {', '.join(changed)}. Верните их: проверяем дерево агента, а не ищем лучшее."] if type(model) is not type(agents) or changed else []


def honest_price(notebook):
    model, value, features = notebook["price_model"], notebook["price_miss"], notebook["features"]
    flats = read_data("flats.csv").merge(read_data("days_online.csv"), on="id")
    if problems := _same_tree(model, DecisionTreeRegressor(min_samples_leaf=2), "price_model"):
        return problems

    def miss(*months):
        part = flats[flats.month.isin(months)]
        return (part.price - model.predict(features(part))).abs().mean()

    if "price" in model.feature_names_in_:
        return ["Среди признаков стоит price, а это сам ответ. Хозяин за ним и пришёл."]
    seen, past = model.tree_.n_node_samples[0], int((flats.month <= 10).sum())
    if seen > past:
        return [f"Дерево обучено на {seen} квартирах, а в прошлом, с января по октябрь, их {past}. Значит, оно видело и те, на которых его проверяют."]
    if tree_saw(model, flats.price[flats.month == 11]):
        return ["Дерево обучено на ноябре и проверено на нём же. Поменялся месяц, а беда та же: модель снова отвечает про знакомые квартиры."]
    if seen != past:
        return [f"Дерево обучено на {seen} квартирах, а с января по октябрь их {past}. Делите по месяцам: учите на прошлом, проверяйте на ноябре, которого дерево не видело."]
    if abs(value - miss(*range(1, 11))) < 1:
        return [f"{money(value)} — это промах на тех же квартирах, на которых дерево училось. Что будет на новых, это число не говорит."]
    if not any(abs(value - miss(*months)) < 1 for months in ((11,), (12,), (11, 12))):
        if "days_online" in model.feature_names_in_ and value > miss(11):
            return [f"price_miss = {money(value)}. Похоже, в ноябре days_online заменён чем-то другим. Это не поможет: дерево уже выучилось на нём и ждёт настоящих дней. Уберите признак и при обучении."]
        return [f"price_miss = {money(value)}, а у этого дерева средний промах в ноябре {money(miss(11))}. Посчитайте его по всем квартирам ноября, без знака."]
    # Если дерево ни разу не спросило про days_online (например, столбец заполнили нулями), подсмотреть ответ оно не могло.
    if dict(zip(model.feature_names_in_, model.feature_importances_)).get("days_online", 0) > 0:
        return [f"Число посчитано честно: {money(value)} на новых квартирах. Но повторить его в работе не выйдет. Посмотрите на признаки и спросите про каждый: знаем ли мы это, когда хозяин ещё заполняет объявление?"]
    return []


def honest_result(notebook):
    result, model, learned = notebook["result"], notebook["fraud_model"], notebook["learn_part"]
    if (seen := result.id.isin(learned.id)).any():
        return [f"В проверке {len(result)} строк, и {seen.sum()} из них модель видела при обучении: номера этих объявлений есть и там, и там. Она их просто узнала."]
    if (copies := result.id.value_counts()).max() > 1:
        return [f"Объявление {copies.idxmax()} встречается в проверке {copies.max()} раз. В жизни каждое выходит один раз, а копии мошенников раздувают точность."]
    listings = _read("listings.csv")
    july = _month(listings, "2027-07-01", "2027-08-01")
    if set(result.id) != set(july.id):
        return [f"В проверке {len(result)} объявлений, и это не весь июль: в нём их {len(july)}. Учите на июне, проверяйте на всём июле."]
    if problems := _same_tree(model, DecisionTreeClassifier(), "fraud_model"):
        return problems
    june = _month(listings, "2027-06-01", "2027-07-01")
    if set(learned.id) != set(june.id):
        return [f"На июле модель проверена честно, но учится она на {learned.id.nunique()} разных объявлениях, а в июне их {len(june)}. Возьмите весь июнь."]
    if model.tree_.n_node_samples[0] != len(learned):
        return ["Модель обучена не на learn_part: число строк другое. Выполните ячейку целиком."]
    if (result.marked != (model.predict(result[OWN]) == 1)).any() or (result.set_index("id").fraud != july.set_index("id").fraud.loc[result.id]).any():
        return ["В result не то, что отвечает модель. Строку, где он создаётся, менять не нужно."]
    return []


v1, v2, v3, v4 = (partial(variant, "1-6", number) for number in (1, 2, 3, 4))
MERGE = 'july_ads.merge(llm, on="id")'
LEARN = 'learn_part = balanced[balanced.published_at < "2027-07-01"]'
TEST = 'test_part = listings[listings.published_at >= "2027-07-01"]'

TASKS = [
    Task(
        joined_by_id,
        right=[v1((MERGE, 'llm.merge(july_ads, on="id")')), v1((MERGE, 'july_ads.join(llm.set_index("id"), on="id")')), v1((MERGE, 'july_ads.assign(prepay=july_ads.id.map(llm.set_index("id").prepay), verdict=july_ads.id.map(llm.set_index("id").verdict))'))],
        wrong=[
            v1((MERGE, 'july_ads.join(llm[["prepay", "verdict"]])')), v1((MERGE, 'listings.merge(llm, on="id")')), v1((MERGE, 'july_ads.reset_index(drop=True).join(llm.sort_values("id", ignore_index=True)[["prepay", "verdict"]])')),
            v1((MERGE, 'july_ads.sort_values("id", ignore_index=True).join(llm[["prepay", "verdict"]])')),
        ],
    ),
    Task(
        together,
        right=[
            v2(("both_threshold = 0.07 ", "both_threshold = 0.09 ")), v2(("both_threshold = 0.07 ", "both_threshold = 0.08 ")),
            v2(("both_threshold = 0.07 ", "both_threshold = 0.0656 ")), v2(('COLUMNS + ["prepay"]', '["prepay", *COLUMNS]')),
        ],
        wrong=[
            v2(("both_threshold = 0.07 ", "both_threshold = own_threshold ")), v2(('["prepay"]', '["verdict"]'), ("both_threshold = 0.07 ", "both_threshold = 0.13 ")), v2(('COLUMNS + ["prepay"]', '["prepay"]')),
            v2(("both_threshold = 0.07 ", "both_threshold = 0.5 ")), v2(("both_threshold = 0.07 ", "both_threshold = 0.03 ")), v2(('["prepay"]', '["fraud"]')),
            v2(('["prepay"]', '["prepay", "verdict"]')), v2(("fit(train[columns], train.fraud)", "fit(july[columns], july.fraud)")), v2(("fit(train[columns], train.fraud)", "fit(valid[columns], valid.fraud)")),
            v2(("fit(train[columns], train.fraud)", "fit(full[columns], full.fraud)")),
        ],
    ),
    Task(
        honest_price,
        right=[v3(("past = flats[flats.month <= 10]", "flats[\"days_online\"] = 0\npast = flats[flats.month <= 10]"), ('"metro"]', '"metro", "days_online"]')), v3(("past = flats[flats.month <= 10]", "past = flats[flats.month < 11]"), ('"metro"]', '"metro"]  # days_online убрали: на сайте это узнают потом')), v3(("november = flats[flats.month == 11]", "november = flats[flats.month >= 11]"))],
        wrong=[
            v3(('"metro"]', '"metro", "days_online"]')), v3(("price_miss = (november.price - price_model.predict(features(november)))", "price_miss = (past.price - price_model.predict(features(past)))")),
            v3(("past = flats[flats.month <= 10]", "past = flats")), v3((".abs().mean()", ".mean()")), v3(('"metro"]', '"metro", "price"]')), v3(('"metro"]', '"metro", "days_online"]'), ("features(november)", "features(november.assign(days_online=0))")),
            v3(("november = flats[flats.month == 11]", "november = flats[flats.month == 10]")),
            v3(("fit(features(past), past.price)", "fit(features(november), november.price)")), v3(("min_samples_leaf=2", "min_samples_leaf=50")),
            v3(("past = flats[flats.month <= 10]\nnovember = flats[flats.month == 11]", "past, november = train_test_split(flats, random_state=0)")),
            v3(('"metro"]', '"metro", "days_online"]'), ("features(november)", "features(november.assign(days_online=past.days_online.median()))")),
        ],
    ),
    Task(
        honest_result,
        right=[v4((LEARN, 'learn_part = listings[listings.published_at < "2027-07-01"]')), v4((LEARN, 'learn_part = balanced[~balanced.id.isin(july.id)]'), (TEST, "test_part = july"))],
        wrong=[
            v4((LEARN, "learn_part = balanced")), v4((TEST, 'test_part = balanced[balanced.published_at >= "2027-07-01"]')), v4((LEARN + "\n" + TEST, "learn_part, test_part = train_test_split(listings, test_size=0.25, random_state=0)")),
            v4((TEST, "test_part = balanced.drop_duplicates()")), v4((TEST, 'test_part = scammers[scammers.published_at >= "2027-07-01"]')),
            v4((LEARN, 'learn_part = balanced[balanced.published_at < "2027-06-21"]')), v4((LEARN, 'learn_part = listings[listings.published_at < "2027-07-01"]'), ("DecisionTreeClassifier(random_state=0)", 'DecisionTreeClassifier(class_weight="balanced", random_state=0)')),
        ],
    ),
]
