# days_online — сколько дней объявление висело на сайте
flats = pd.read_csv("../data/flats.csv").merge(pd.read_csv("../data/days_online.csv"), on="id")
columns_price = ["rooms", "area", "year", "floor", "metro"]


def features(table):
    return table[columns_price].join(pd.get_dummies(table.district).astype(int))


past = flats[flats.month <= 10]
november = flats[flats.month == 11]

price_model = DecisionTreeRegressor(min_samples_leaf=2, random_state=0).fit(features(past), past.price)
price_miss = (november.price - price_model.predict(features(november))).abs().mean()
print("средняя ошибка:", round(price_miss), "₽")
