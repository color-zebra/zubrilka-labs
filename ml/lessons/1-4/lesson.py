# %% [markdown]
# # Урок 1-4. 98 % верных и ни одного пойманного
#
# | Ячейки | Что с ними делать |
# |---|---|
# | начинаются с `# Задание` | менять строки со стрелкой `# ←` и выполнять |
# | остальные | просто выполнять по порядку, сверху вниз |

# %%
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from lab import checks_for, solved

check = checks_for("1-4")
listings = pd.read_csv("../data/listings.csv", parse_dates=["published_at"])
listings["cheap"] = 1 - listings.price / listings.typical_price  # насколько дешевле похожих
listings[["id", "published_at", "district", "price", "typical_price", "cheap", "account_days", "photos", "fraud"]].head()

# %% [markdown]
# `fraud` — ответ: 1 — мошенник, 0 — честный хозяин. Делим по времени: первые двадцать дней июня — обучающая часть, последние
# десять — проверочная, июль — тестовая.

# %%
train = listings[listings.published_at < "2027-06-21"]
valid = listings[(listings.published_at >= "2027-06-21") & (listings.published_at < "2027-07-01")]
test = listings[listings.published_at >= "2027-07-01"]

for name, part in {"обучающая": train, "проверочная": valid, "тестовая": test}.items():
    print(name, "- объявлений:", len(part), " мошенников:", part.fraud.sum())

# %% [markdown]
# Самая простая система на свете: считать честными всех. Доля верных ответов у неё такая.

# %%
nobody = pd.Series(False, index=valid.index)
print("верных ответов:", round((nobody == (valid.fraud == 1)).mean() * 100, 1), "%")

# %% [markdown]
# ## Задание 1. Два честных числа
#
# Обе функции получают два столбца из `True` и `False`: `marked` — кого система пометила, `fraud` — кто мошенник на самом деле.
#
# - `precision`, **точность**: какая доля помеченных — правда мошенники. Если не помечен никто, верните 0.
# - `recall`, **полнота**: какая доля всех мошенников поймана.

# %%
# Задание 1. Меняйте строки со стрелкой
def precision(marked, fraud):
    caught = (marked & fraud).sum()  # помечен и при этом мошенник
    return caught  # ←


def recall(marked, fraud):
    caught = (marked & fraud).sum()
    return caught  # ←


# Проба: пометим всех, кто просит на треть меньше обычного.
rule = valid.cheap > 0.33
print("помечено", rule.sum(), " точность", precision(rule, valid.fraud == 1), " полнота", recall(rule, valid.fraud == 1))

check(1)

# %% [markdown]
# ## Задание 2. Модель вместо правила
#
# Логистическая регрессия складывает признаки, каждый со своим весом, и превращает сумму в вероятность: насколько объявление
# похоже на мошенническое. Сейчас она смотрит только на цену. Дайте ей **ещё два признака: возраст аккаунта и число фотографий**.

# %%
# Задание 2. Меняйте строку со стрелкой
FEATURES = ["cheap"]  # ←

model = make_pipeline(StandardScaler(), LogisticRegression()).fit(train[FEATURES], train.fraud)
chance = pd.Series(model.predict_proba(valid[FEATURES])[:, 1], index=valid.index)

top = valid.assign(chance=chance).sort_values("chance", ascending=False).head(80)
print("среди 80 самых подозрительных мошенников:", top.fraud.sum(), "из", valid.fraud.sum())
print(top[["id", *FEATURES, "chance", "fraud"]].head())

check(2)

# %% [markdown]
# ## Задание 3. Порог
#
# Модератор успевает проверить 8 объявлений в день. Проверочная часть — это десять дней, значит, помечать можно **не больше 80**.
# И не меньше 65: зачем ему сидеть без дела.
#
# Ячейка помечает всех, у кого вероятность не меньше порога, и печатает, что вышло, для каждого порога из списка. Подберите
# `threshold`.

# %%
# Задание 3. Меняйте строку со стрелкой
threshold = 0.5  # ←

for t in [0.5, 0.3, 0.2, 0.05, threshold]:
    marked = chance >= t
    exact, full = precision(marked, valid.fraud == 1), recall(marked, valid.fraud == 1)
    print(f"порог {t}: помечено {marked.sum()}, точность {exact:.0%}, полнота {full:.0%}")

check(3)

# %% [markdown]
# Когда `check(3)` ответит «Верно», решение принято: признаки и порог выбраны. Тогда откроется июль.

# %%
if solved(3):
    july = pd.Series(model.predict_proba(test[FEATURES])[:, 1], index=test.index) >= threshold
    real = test.fraud == 1
    print(f"помечено {july.sum()} из {len(test)}, поймано {(july & real).sum()} из {real.sum()}")
    print(f"точность {precision(july, real):.0%}, полнота {recall(july, real):.0%}, верных ответов {(july == real).mean():.1%}")
    rows = real.map({True: "мошенник", False: "честный"})
    columns = july.map({True: "помечен", False: "не помечен"})
    print(pd.crosstab(rows, columns, rownames=[""], colnames=[""]))
else:
    print("Июль пока закрыт: сначала решите задание 3.")

# %% [markdown]
# Не заучила ли модель ответы? Посчитаем те же два числа на обучающей части.

# %%
if solved(3):
    known = pd.Series(model.predict_proba(train[FEATURES])[:, 1], index=train.index) >= threshold
    answers = train.fraud == 1
    print(f"обучающая часть: точность {precision(known, answers):.0%}, полнота {recall(known, answers):.0%}")
    print(f"июль:            точность {precision(july, real):.0%}, полнота {recall(july, real):.0%}")

# %% [markdown]
# ## Задание 4. Модель, которая боится пропустить
#
# Мошенников всего 2 %, и модель привыкла говорить «честный». Настройка `class_weight="balanced"` велит ей считать каждого мошенника
# за полсотни честных. Ячейка обучает такую модель и берёт для неё прежний порог. Подберите **новый** по тому же правилу: от 65 до
# 80 помеченных в проверочной части.

# %%
# Задание 4. Меняйте строку со стрелкой
strict = make_pipeline(StandardScaler(), LogisticRegression(class_weight="balanced")).fit(train[FEATURES], train.fraud)
strict_chance = pd.Series(strict.predict_proba(valid[FEATURES])[:, 1], index=valid.index)

strict_threshold = threshold  # ←

strict_marked = strict_chance >= strict_threshold
print("помечено", strict_marked.sum(), " поймано", (strict_marked & (valid.fraud == 1)).sum(), "из", valid.fraud.sum())

check(4)
