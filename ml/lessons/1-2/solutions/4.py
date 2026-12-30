sizes = [300, 1000, 3000, 8000, 15000]
houses = valid[valid.year < 1960]  # ← оставьте только старые дома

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
