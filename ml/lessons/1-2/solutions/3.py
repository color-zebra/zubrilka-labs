leaf = 50  # ←

leafy = DecisionTreeRegressor(min_samples_leaf=leaf, random_state=0).fit(features(train), train.price)
print("на знакомых:", round(average_miss(leafy, train)), "₽, на новых:", round(average_miss(leafy, valid)), "₽")
