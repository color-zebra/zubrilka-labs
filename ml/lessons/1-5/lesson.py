# %% [markdown]
# # Урок 1-5. Модель подсмотрела ответ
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
from lab import as_published, checks_for

check = checks_for("1-5")


def read(name):
    table = pd.read_csv(f"../data/{name}", parse_dates=["published_at", "phone_blocked_at"])
    return table.assign(cheap=1 - table.price / table.typical_price)


listings = read("listings.csv")
train = listings[listings.published_at < "2027-06-21"]
valid = listings[(listings.published_at >= "2027-06-21") & (listings.published_at < "2027-07-01")]
july = listings[listings.published_at >= "2027-07-01"]

# %% [markdown]
# Новый столбец — `phone_blocked_at`: когда телефон из объявления попал в чёрный список. Пусто (`NaT`) — никогда.

# %%
july[["id", "published_at", "phone_blocked_at", "fraud"]].iloc[47:51]

# %% [markdown]
# Две функции на весь урок. `learn` обучает вчерашнюю модель и подбирает к ней порог: 80 помеченных за десять проверочных дней.
# `score` говорит, что вышло на другой таблице.

# %%
def learn(table, columns, prepare):
    model = make_pipeline(StandardScaler(), LogisticRegression()).fit(prepare(table)[columns], table.fraud)
    chance = pd.Series(model.predict_proba(prepare(valid)[columns])[:, 1])
    return model, chance.nlargest(80).min()


def score(name, model, threshold, table):
    marked = model.predict_proba(table[model.feature_names_in_])[:, 1] >= threshold
    print(f"{name}: помечено {marked.sum()}, поймано {table.fraud[marked].sum()} из {table.fraud.sum()}")


# %% [markdown]
# ## Задание 1. Телефон из чёрного списка
#
# Логично: телефон в чёрном списке — плохой знак. Выполните ячейку. В июле модель ловит **всех**. А вторая строка — те же
# объявления, но какими сайт видел их **в минуту публикации**.
#
# Исправьте `phone_blocked`: телефон считается заблокированным, только если он был в чёрном списке **уже до публикации**
# объявления.

# %%
# Задание 1. Меняйте строку со стрелкой
def phone_blocked(table):
    return table.phone_blocked_at.notna()  # ← notna — «не пусто»


def prepare(table):
    return table.assign(phone=phone_blocked(table).astype(int))


COLUMNS = ["cheap", "account_days", "photos", "phone"]
model, threshold = learn(train, COLUMNS, prepare)
score("июль, запись сегодня     ", model, threshold, prepare(july))
score("июль, в минуту публикации", model, threshold, prepare(as_published(july)))

check(1)

# %% [markdown]
# Посмотрим на мошенников июля: когда вышло объявление и когда заблокировали телефон.

# %%
july[july.fraud == 1][["published_at", "phone_blocked_at"]].head(6)

# %% [markdown]
# ## Старые ответы
#
# Два месяца, на которых мы учимся, просмотрели целиком. А до них есть ещё четыре: `old`, 24 тысячи объявлений. Кажется, глупо
# не взять. Заодно дадим модели район. Обучим и посмотрим, кого она помечает в июле.

# %%
DISTRICTS = ["Вокзальный", "Заречный", "Парковый", "Северный", "Центральный"]


def prepare_more(table):
    return prepare(table).join(pd.get_dummies(table.district).astype(int))


old = read("old_answers.csv")
many = pd.concat([old, train], ignore_index=True)
first, first_threshold = learn(many, COLUMNS + DISTRICTS, prepare_more)
score("июль", first, first_threshold, prepare_more(july))

result = july.assign(marked=first.predict_proba(prepare_more(july)[COLUMNS + DISTRICTS])[:, 1] >= first_threshold)

# %% [markdown]
# ## Задание 2. Кого тревожат зря
#
# Общее число не хуже вчерашнего. Но кому достаются ложные тревоги? Посчитайте, какая доля **честных** хозяев помечена **в каждом
# районе**. В `result` есть столбцы `marked` (помечен ли), `fraud` и `district`.

# %%
# Задание 2. Меняйте строку со стрелкой
alarms = result.marked.mean()  # ←

print(alarms)

check(2)

# %% [markdown]
# Откуда это взялось? Сравним, сколько мошенников нашли в старых ответах и сколько их нашли, когда просмотрели всех.

# %%
print("доля найденных мошенников, %")
pd.DataFrame({
    "старые ответы": old.groupby("district").fraud.mean() * 100,
    "просмотрено целиком": listings.groupby("district").fraud.mean() * 100,
}).round(1)

# %% [markdown]
# ## Задание 3. Обучить честнее
#
# Поменяйте, на чём учить (`source`: `train`, `old` или `many`) или давать ли модели район (`columns`), чтобы она перестала
# придираться к Заречному:
#
# - честных хозяев там помечают **не больше чем в полтора раза чаще**, чем в остальных районах;
# - модель ловит не меньше 55 мошенников в месяц;
# - четыре признака из `COLUMNS` остаются;
# - порог прежний по смыслу: 80 помеченных за десять дней. Его подбирает `learn`, трогать его не нужно.
#
# Проверка возьмёт четыре других месяца, которых в тетради нет.

# %%
# Задание 3. Меняйте строки со стрелкой
source = many  # ←
columns = COLUMNS + DISTRICTS  # ←

fair, fair_threshold = learn(source, columns, prepare_more)
score("июль", fair, fair_threshold, prepare_more(july))

fair_marked = fair.predict_proba(prepare_more(july)[columns])[:, 1] >= fair_threshold
honest = july.assign(marked=fair_marked)[july.fraud == 0]
print("ложные тревоги, %")
print((honest.groupby("district").marked.mean() * 100).round(1))

check(3)
