depths = [1, 2, 3, 4, 6, 8, 10, 12, 15, 20]  # ←
depth = 6  # ←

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
