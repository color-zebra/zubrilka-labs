valid = raw[~raw.id.isin(train.id)]  # ←

honest_miss = (valid.price - endless.predict(features(valid))).abs().mean()
print("квартир в проверке:", len(valid), " дерево без предела ошибается на", round(honest_miss), "₽")
