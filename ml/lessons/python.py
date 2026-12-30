# %% [markdown]
# # Python глазами JS-разработчика
#
# Здесь только то, что встретится в тетрадях практикума. Ячейки можно запускать (`Shift+Enter`) и менять: ничего не сломается.

# %% [markdown]
# ## Переменные, списки, словари
#
# `const` и `let` нет: имя просто получает значение. Точки с запятой не нужны, комментарий начинается с `#`.
# Вместо `true`, `false`, `null` пишут `True`, `False`, `None`.

# %%
rooms = 2                                  # const rooms = 2;
is_old = True                              # const isOld = true;
prices = [47000, 52000, 61000]             # массив, здесь — список
flat = {"rooms": 2, "price": 47000}        # объект, здесь — словарь

print(prices[0], len(prices), flat["price"])    # len(prices) вместо prices.length

# %% [markdown]
# **Срез** берёт кусок списка: `prices[:2]` — два первых. Это как `prices.slice(0, 2)`: начало входит, конец нет.

# %%
prices[:2]

# %% [markdown]
# Последняя строка ячейки показывает своё значение сама, без `print`.

# %% [markdown]
# ## Отступы вместо фигурных скобок
#
# Тело функции, цикла и условия — это строки с одинаковым отступом. Обычно четыре пробела. Кончился отступ — кончилось тело.

# %%
def rent_per_meter(price, area):           # function rentPerMeter(price, area) {
    return price / area                    #   return price / area; }


for price in prices:                       # for (const price of prices) {
    if price > 50000:                      #   if (price > 50000) {
        print("дорого:", price)

# %% [markdown]
# ## Аргументы по имени
#
# В JS настройки передают объектом: `createTree({ maxDepth: 6 })`. В Python имя аргумента пишут прямо в вызове: `Tree(max_depth=6)`.
# Порядок таких аргументов не важен.

# %%
print("а", "б", "в", sep=" | ")            # sep — чем разделить

# %% [markdown]
# ## Строка со вставками
#
# Буква `f` перед кавычкой — то же, что обратные кавычки в JS.

# %%
f"{rooms} комнаты, {flat['price']} ₽"      # `${rooms} комнаты, ${flat.price} ₽`

# %% [markdown]
# ## Импорт
#
# `import pandas as pd` — как `import * as pd from "pandas"`. А `from lab import checks_for` — как `import { checks_for } from "lab"`.

# %%
import pandas as pd

# %% [markdown]
# ## Таблица
#
# Библиотека pandas хранит таблицу целиком. Представьте массив объектов, у которого можно взять сразу весь столбец.

# %%
flats = pd.DataFrame({
    "district": ["Северный", "Заречный", "Северный", "Заречный"],
    "rooms": [1, 2, 2, 1],
    "price": [44000, 55000, 58000, 41000],
})
flats

# %% [markdown]
# **Столбец:** `flats["price"]` или короче, `flats.price`. С целым столбцом считают сразу, без цикла и без `map`.

# %%
flats.price / 1000

# %%
flats.price.mean()                         # среднее по столбцу

# %% [markdown]
# **Отбор строк:** `flats[flats.rooms == 2]`. Это `flats.filter((flat) => flat.rooms === 2)`, только без стрелки.
# Внутри скобок получается столбец из `True` и `False`, и таблица оставляет строки, где стоит `True`.

# %%
flats[flats.rooms == 2]

# %% [markdown]
# **Два условия сразу:** вместо `&&` стоит один `&`, вместо `||` — один `|`, а каждое условие берут в скобки. Не то, что отобрано, даёт `~`.

# %%
flats[(flats.rooms == 2) & (flats.price < 57000)]

# %% [markdown]
# **По группам:** `groupby` раскладывает строки по кучкам, как `Object.groupBy`, а дальше считает по каждой.

# %%
flats.groupby("district").price.max()      # самая дорогая в каждом районе

# %% [markdown]
# Столбцов может быть несколько, тогда их дают списком: `flats.groupby(["district", "rooms"])`.
