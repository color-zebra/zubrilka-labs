source = train  # ←
columns = COLUMNS  # ←

fair, fair_threshold = learn(source, columns, prepare_more)
score("июль", fair, fair_threshold, prepare_more(july))

fair_marked = fair.predict_proba(prepare_more(july)[columns])[:, 1] >= fair_threshold
honest = july.assign(marked=fair_marked)[july.fraud == 0]
print("ложные тревоги, %")
print((honest.groupby("district").marked.mean() * 100).round(1))
