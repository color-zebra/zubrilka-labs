columns = COLUMNS + ["prepay"]  # ←
both_threshold = 0.07  # ←

both = make_pipeline(StandardScaler(), LogisticRegression()).fit(train[columns], train.fraud)
print("на проверочной части помечено", (both.predict_proba(valid[columns])[:, 1] >= both_threshold).sum())
