# %% [markdown]
# # Урок 1-2. Дерево выучило ответы
#
# | Ячейки | Что с ними делать |
# |---|---|
# | начинаются с `# Задание` | менять строки со стрелкой `# ←` и выполнять |
# | остальные | просто выполнять по порядку, сверху вниз |

# %%
import matplotlib.pyplot as plt
import pandas as pd
from sklearn.tree import DecisionTreeRegressor
from lab import checks_for, explain

check = checks_for("1-2")
flats = pd.read_csv("../data/flats.csv")

train = flats[flats.month <= 10]  # по этим квартирам дерево учится
valid = flats[flats.month == 11]  # этих оно не видело
print("учимся на", len(train), " проверяем на", len(valid))

# %% [markdown]
# Две функции, которые понадобятся весь урок. `features` готовит признаки: дерево умеет сравнивать только числа, поэтому район
# превращается в пять столбцов «это Заречный?», «это Северный?» с ответом да или нет. `average_miss` считает средний размер промаха.

# %%
def features(table):
    return pd.get_dummies(table[["district", "rooms", "area", "year", "floor", "metro"]])


def average_miss(model, table):
    guess = model.predict(features(table))
    return (table.price - guess).abs().mean()


features(train).head(3)

# %% [markdown]
# Нынешняя подсказка, медиана похожих. Её число нужно побить.

# %%
hints = train.groupby(["district", "rooms"]).price.median().rename("hint")
hint_miss = (valid.price - valid.join(hints, on=["district", "rooms"]).hint).abs().mean()
print("медиана ошибается на", round(hint_miss), "₽")

# %% [markdown]
# ## Задание 1. Ошибка в пять рублей
#
# `fit` обучает дерево: показывает ему признаки и цены. Вопросов оно может задать сколько угодно. Выполните ячейку: ошибка —
# несколько рублей. Но посчитана она на тех же квартирах, по которым дерево училось. Посчитайте честно: на ноябрьских
# квартирах `valid`, которых оно **не видело**.

# %%
# Задание 1. Меняйте строку со стрелкой
endless = DecisionTreeRegressor(random_state=0).fit(features(train), train.price)
endless_miss = average_miss(endless, train)  # ←

print("дерево без предела ошибается на", round(endless_miss), "₽, медиана — на", round(hint_miss), "₽")

check(1)

# %% [markdown]
# Сколько вопросов подряд задаёт это дерево и сколько у него листьев, то есть готовых ответов?

# %%
print("вопросов подряд:", endless.get_depth(), " листьев:", endless.get_n_leaves(), " квартир:", len(train))

# %% [markdown]
# ## Задание 2. Сколько вопросов разрешить
#
# `max_depth` — сколько вопросов подряд дерево может задать. Это число называют **глубиной** дерева. Сначала впишите в `depths`
# глубины для пробы: **не меньше шести разных чисел, среди них 1 и хотя бы одно от 15 и больше**. Ячейка обучит
# дерево на каждой и нарисует две кривые. Нашли самую низкую точку? Попробуйте ещё глубины слева и справа от неё: дно может прятаться
# между вашими числами. Потом выберите по графику `depth`: ошибка на новых квартирах должна быть почти самой маленькой, не больше чем
# на 5 % хуже лучшей.

# %%
# Задание 2. Меняйте строки со стрелкой
depths = [1, 2, 3]  # ←
depth = 1  # ←

curve = []
for d in depths:
    model = DecisionTreeRegressor(max_depth=d, random_state=0).fit(features(train), train.price)
    curve.append({"depth": d, "train": average_miss(model, train), "valid": average_miss(model, valid)})
curve = pd.DataFrame(curve).set_index("depth").round()
tree = DecisionTreeRegressor(max_depth=depth, random_state=0).fit(features(train), train.price)

curve.plot(marker="o", xlabel="вопросов подряд", ylabel="средний промах, ₽", ylim=(0, 10000), figsize=(7, 4))
plt.legend(["на знакомых квартирах", "на новых"])
plt.show()
print(curve)
print("выбрана глубина", depth, " ошибка на новых:", round(average_miss(tree, valid)), "₽")

check(2)

# %% [markdown]
# ## Что спрашивает дерево
#
# Проведём по вашему дереву квартиру, с которой начались жалобы: двушка в 50 м² в доме 1935 года, до метро 15 минут. Медиана
# похожих называет для неё 57 500 ₽, а сдали её за 47 000. Функция `explain` печатает вопросы по порядку.

# %%
complaint = pd.DataFrame([{"district": "Северный", "rooms": 2, "area": 50, "year": 1935, "floor": 3, "metro": 15}])
row = features(complaint).reindex(columns=features(train).columns, fill_value=False)
explain(tree, row)

# %% [markdown]
# ## Задание 3. Другое лекарство
#
# Можно не ограничивать число вопросов, а потребовать, чтобы в каждом листе было не меньше `leaf` квартир. Тогда ответ листа —
# среднее по многим, а не цена одной квартиры. Попробуйте 5, 50, 500 и 5000 и оставьте то, с которым ошибка на новых не больше
# чем на 5 % хуже лучшей. Глубину здесь не ограничивайте.

# %%
# Задание 3. Меняйте строку со стрелкой
leaf = 1  # ←

leafy = DecisionTreeRegressor(min_samples_leaf=leaf, random_state=0).fit(features(train), train.price)
print("на знакомых:", round(average_miss(leafy, train)), "₽, на новых:", round(average_miss(leafy, valid)), "₽")

check(3)

# %% [markdown]
# ## Задание 4. Помогут ли ещё данные
#
# Обучим дерево на трёхстах квартирах, потом на тысяче и так далее и посмотрим, как падает ошибка на новых. Чёрная линия — все
# дома. Добавьте вторую: тот же промах, но **только в старых домах** (построены до 1960 года), тоже на новых квартирах.

# %%
# Задание 4. Меняйте строку со стрелкой
sizes = [300, 1000, 3000, 8000, 15000]
houses = valid  # ← оставьте только старые дома

all_curve, old_curve = [], []
for size in sizes:
    part = train.sample(size, random_state=0)
    model = DecisionTreeRegressor(max_depth=6, random_state=0).fit(features(part), part.price)
    all_curve.append(average_miss(model, valid))
    old_curve.append(average_miss(model, houses))

plt.figure(figsize=(7, 4))
plt.plot(sizes, all_curve, "o-", color="black", label="все дома")
plt.plot(sizes, old_curve, "o--", color="tab:red", label="старые дома")
plt.xlabel("квартир в обучении")
plt.ylabel("средний промах на новых, ₽")
plt.ylim(0, 12000)
plt.legend()
plt.show()
print("все дома:   ", [round(value) for value in all_curve])
print("старые дома:", [round(value) for value in old_curve])

check(4)
