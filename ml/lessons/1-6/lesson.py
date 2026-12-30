# %% [markdown]
# # Урок 1-6. Языковая модель и чужая тетрадь
#
# | Ячейки | Что с ними делать |
# |---|---|
# | задания 1 и 2 | менять строки со стрелкой `# ←` и выполнять |
# | задания 3 и 4 | найти ошибки самим: стрелок нет, менять можно любую строку |
# | остальные | просто выполнять по порядку, сверху вниз |

# %%
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor
from lab import checks_for, solved

check = checks_for("1-6")
listings = pd.read_csv("../data/listings.csv", parse_dates=["published_at", "phone_blocked_at"])
listings["cheap"] = 1 - listings.price / listings.typical_price
# phone: телефон был в чёрном списке ещё до публикации
listings["phone"] = (listings.phone_blocked_at < listings.published_at).astype(int)
july_ads = listings[listings.published_at >= "2027-07-01"]


def score(name, marked, fraud):
    caught = (marked & (fraud == 1)).sum()
    precision, recall = caught / max(marked.sum(), 1), caught / fraud.sum()
    print(f"{name}: помечено {marked.sum()}, поймано {caught} из {fraud.sum()}, "
          f"точность {precision:.0%}, полнота {recall:.0%}")


# %% [markdown]
# ## Что ответила языковая модель
#
# Она прочитала все 12 тысяч объявлений и про каждое ответила на два вопроса: `prepay` — просят ли деньги до встречи, `verdict` —
# похоже ли на мошенничество. Ответы записаны заранее, строки лежат не по порядку.

# %%
llm = pd.read_csv("../data/llm/answers.csv")
llm.head()

# %% [markdown]
# ## Задание 1. Соединить по номеру
#
# Сейчас ответы приклеены к объявлениям июля просто по порядку строк. Соедините таблицы **по номеру объявления**.

# %%
# Задание 1. Меняйте строку со стрелкой
answers = july_ads.reset_index(drop=True).join(llm[["prepay", "verdict"]])  # ←

print("строк:", len(answers))
score("LLM", answers.verdict == 1, answers.fraud)

check(1)

# %% [markdown]
# Теперь своя модель из прошлого урока, на тех же объявлениях. Она учится на первых двадцати днях июня, порог выбран на последних
# десяти: 80 помеченных.

# %%
full = listings.merge(llm, on="id")
train = full[full.published_at < "2027-06-21"]
valid = full[(full.published_at >= "2027-06-21") & (full.published_at < "2027-07-01")]
july = full[full.published_at >= "2027-07-01"]

COLUMNS = ["cheap", "account_days", "photos", "phone"]
own = make_pipeline(StandardScaler(), LogisticRegression()).fit(train[COLUMNS], train.fraud)
own_threshold = pd.Series(own.predict_proba(valid[COLUMNS])[:, 1]).nlargest(80).min().round(4)

print("порог", own_threshold)
score("своя модель", own.predict_proba(july[COLUMNS])[:, 1] >= own_threshold, july.fraud)
score("LLM        ", july.verdict == 1, july.fraud)

# %% [markdown]
# ## Задание 2. Вместе
#
# Дайте своей модели ещё один признак: ответ LLM на вопрос **«просят ли деньги до встречи»**. И подберите порог заново: от 65 до 80
# помеченных в проверочной части. Июль откроется в следующей ячейке, когда порог выбран.

# %%
# Задание 2. Меняйте строки со стрелкой
columns = COLUMNS  # ←
both_threshold = own_threshold  # ←

both = make_pipeline(StandardScaler(), LogisticRegression()).fit(train[columns], train.fraud)
print("на проверочной части помечено", (both.predict_proba(valid[columns])[:, 1] >= both_threshold).sum())

check(2)

# %% [markdown]
# Что вышло в июле. А строкой ниже та же модель с тем же порогом на обучающей части: не заучила ли она ответы?

# %%
if solved(2):
    score("вместе, июль   ", both.predict_proba(july[columns])[:, 1] >= both_threshold, july.fraud)
    score("обучающая часть", both.predict_proba(train[columns])[:, 1] >= both_threshold, train.fraud)
else:
    print("Июль пока закрыт: сначала решите задание 2.")

# %% [markdown]
# # Тетрадь агента
#
# Основатель попросил ИИ-агента «сделать обе модели поточнее» и принёс вам результат. Код рабочий, числа прекрасные. Стрелок
# больше нет: где ошибки и сколько их, решаете вы.
#
# ## Задание 3. Цена
#
# > **Агент:** Готово! Добавил признак из базы и подобрал дерево. Средняя ошибка 973 ₽, у медианы была 5 274 ₽.
#
# Сделайте так, чтобы числу в `price_miss` можно было верить. Вид дерева не меняйте. Имена `features`,
# `price_model` и `price_miss` тоже оставьте, по ним смотрит проверка.

# %%
# Задание 3. Найдите, что не так, и исправьте
# days_online — сколько дней объявление висело на сайте
flats = pd.read_csv("../data/flats.csv").merge(pd.read_csv("../data/days_online.csv"), on="id")
columns_price = ["rooms", "area", "year", "floor", "metro", "days_online"]


def features(table):
    return table[columns_price].join(pd.get_dummies(table.district).astype(int))


past = flats[flats.month <= 10]
november = flats[flats.month == 11]

price_model = DecisionTreeRegressor(min_samples_leaf=2, random_state=0).fit(features(past), past.price)
price_miss = (past.price - price_model.predict(features(past))).abs().mean()
print("средняя ошибка:", round(price_miss), "₽")

check(3)

# %% [markdown]
# ## Задание 4. Мошенники
#
# > **Агент:** Мошенников было мало, всего 2 %, поэтому я добавил копии их объявлений, чтобы мошенников и честных стало поровну. Точность 98 %,
# > полнота 100 %!
#
# Модель должна отвечать за июль, а учиться может на всём июне. Сделайте так, чтобы `result` был настоящим. Вид дерева и признаки
# не меняйте. Имена `learn_part`, `fraud_model` и `result` тоже оставьте, по ним смотрит проверка.

# %%
# Задание 4. Найдите, что не так, и исправьте
scammers = listings[listings.fraud == 1]
balanced = pd.concat([listings] + [scammers] * 49)  # каждый мошенник теперь записан 50 раз
# Случайная четверть — на проверку
learn_part, test_part = train_test_split(balanced, test_size=0.25, random_state=0)

fraud_model = DecisionTreeClassifier(random_state=0).fit(learn_part[COLUMNS], learn_part.fraud)
result = test_part.assign(marked=fraud_model.predict(test_part[COLUMNS]) == 1)
score("дерево агента", result.marked, result.fraud)

check(4)
