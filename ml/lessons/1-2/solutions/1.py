endless = DecisionTreeRegressor(random_state=0).fit(features(train), train.price)
endless_miss = average_miss(endless, valid)  # ←

print("дерево без предела ошибается на", round(endless_miss), "₽, медиана — на", round(hint_miss), "₽")
