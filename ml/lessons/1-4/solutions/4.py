strict = make_pipeline(StandardScaler(), LogisticRegression(class_weight="balanced")).fit(train[FEATURES], train.fraud)
strict_chance = pd.Series(strict.predict_proba(valid[FEATURES])[:, 1], index=valid.index)

strict_threshold = 0.85  # ←

strict_marked = strict_chance >= strict_threshold
print("помечено", strict_marked.sum(), " поймано", (strict_marked & (valid.fraud == 1)).sum(), "из", valid.fraud.sum())
