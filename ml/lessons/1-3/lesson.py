# %% [markdown]
# # Урок 1-3. Модель только для старых домов
#
# | Ячейки | Что с ними делать |
# |---|---|
# | начинаются с `# Задание` | менять строки со стрелкой `# ←` и выполнять |
# | остальные | просто выполнять по порядку, сверху вниз |

# %%
import pandas as pd
from sklearn.tree import DecisionTreeRegressor
from lab import checks_for, open_test

check = checks_for("1-3")


def features(table):
    return pd.get_dummies(table[["district", "rooms", "area", "year", "floor", "metro"]])


# %% [markdown]
# Сегодня другая таблица: `rentals`, выгрузка из базы «Ключа» как есть. Каждая строка — одна сдача.

# %%
rentals = pd.read_csv("../data/rentals.csv")
train = rentals[rentals.month <= 10]
raw = rentals[rentals.month == 11]
print("учимся на", len(train), " в ноябре сдали", len(raw))

# %% [markdown]
# Вчерашнее дерево без предела и медиана, та же проверка на одиннадцатом месяце. Вчера дерево проиграло: 6449 против 5274.

# %%
hints = train.groupby(["district", "rooms"]).price.median().rename("hint")
endless = DecisionTreeRegressor(random_state=0).fit(features(train), train.price)

endless_miss = (raw.price - endless.predict(features(raw))).abs()
hint_miss = (raw.price - raw.join(hints, on=["district", "rooms"]).hint).abs()
print("дерево без предела:", round(endless_miss.mean()), " медиана:", round(hint_miss.mean()))

# %% [markdown]
# Дерево вдруг победило. Посмотрим на одну квартиру.

# %%
rentals[rentals.id == raw.id[raw.id.isin(train.id)].iloc[0]]

# %% [markdown]
# ## Задание 1. Убрать знакомых
#
# Квартиру сдали весной, жильцы съехали, и в ноябре её сдали снова. Дерево помнит её цену. Уберите из ноября все квартиры,
# которые дерево уже видело: их `id` есть в `train`.

# %%
# Задание 1. Меняйте строку со стрелкой
valid = raw  # ←

honest_miss = (valid.price - endless.predict(features(valid))).abs().mean()
print("квартир в проверке:", len(valid), " дерево без предела ошибается на", round(honest_miss), "₽")

check(1)

# %% [markdown]
# ## Задание 2. Кому стало лучше
#
# Теперь дерево с шестью вопросами. В таблице `report` по строке на квартиру: старый ли дом, промах медианы и промах дерева.
# Среднее по всем уже посчитано. Нужна таблица из двух строк: **отдельно старые дома и отдельно остальные**.

# %%
# Задание 2. Меняйте строку со стрелкой
tree = DecisionTreeRegressor(max_depth=6, random_state=0).fit(features(train), train.price)
report = pd.DataFrame({
    "old": valid.year < 1960,
    "median": (valid.price - valid.join(hints, on=["district", "rooms"]).hint).abs(),
    "tree": (valid.price - tree.predict(features(valid))).abs(),
})
by_group = report[["median", "tree"]].mean()  # ←

print(by_group.round())

check(2)

# %% [markdown]
# ## Задание 3. Каждому своё
#
# `advise` получает таблицу квартир и возвращает совет для каждой. Внутри уже есть оба ответа: `hint` — медиана похожих, `guess` —
# ответ дерева. Верните для **старых домов** (до 1960 года) ответ дерева, а для **остальных** — медиану.

# %%
# Задание 3. Меняйте строку со стрелкой
def advise(table):
    hint = table.join(hints, on=["district", "rooms"]).hint
    guess = pd.Series(tree.predict(features(table)), index=table.index)
    return hint  # ←


print("средний промах совета:", round((valid.price - advise(valid)).abs().mean()), "₽")

check(3)

# %% [markdown]
# ## Задание 4. Декабрь
#
# Решение принято. Теперь откроем двенадцатый месяц, который до сих пор никто не трогал. `open_test` отдаёт его квартиры с
# вашим советом в столбце `guess`. Пока задание 3 не решено, таблица приходит пустой, а вместо чисел стоит `nan`.
#
# В декабре тоже есть квартиры, которые дерево видело. Уберите их и посчитайте три числа: средний промах по всем, в старых домах и
# в остальных.

# %%
# Задание 4. Меняйте строки со стрелкой
december = open_test(advise)
fresh = december  # ←
miss = (fresh.price - fresh.guess).abs()
final_all = miss.mean()
final_old = ...  # ←
final_rest = ...  # ←

print("все:", final_all, " старые:", final_old, " остальные:", final_rest)

check(4)

# %% [markdown]
# Для сравнения — медиана на тех же декабрьских квартирах, без дерева.

# %%
hint_december = fresh.join(hints, on=["district", "rooms"]).hint
print(f"одна медиана: {(fresh.price - hint_december).abs().mean():.0f} ₽")
