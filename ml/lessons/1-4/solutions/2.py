FEATURES = ["cheap", "account_days", "photos"]  # ←

model = make_pipeline(StandardScaler(), LogisticRegression()).fit(train[FEATURES], train.fraud)
chance = pd.Series(model.predict_proba(valid[FEATURES])[:, 1], index=valid.index)

top = valid.assign(chance=chance).sort_values("chance", ascending=False).head(80)
print("среди 80 самых подозрительных мошенников:", top.fraud.sum(), "из", valid.fraud.sum())
print(top[["id", *FEATURES, "chance", "fraud"]].head())
