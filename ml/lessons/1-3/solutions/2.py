tree = DecisionTreeRegressor(max_depth=6, random_state=0).fit(features(train), train.price)
report = pd.DataFrame({
    "old": valid.year < 1960,
    "median": (valid.price - valid.join(hints, on=["district", "rooms"]).hint).abs(),
    "tree": (valid.price - tree.predict(features(valid))).abs(),
})
by_group = report.groupby("old")[["median", "tree"]].mean()  # ←

print(by_group.round())
