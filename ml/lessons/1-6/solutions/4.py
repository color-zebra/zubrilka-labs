scammers = listings[listings.fraud == 1]
balanced = pd.concat([listings] + [scammers] * 49)  # каждый мошенник теперь записан 50 раз
# Учим на июне, копии только здесь. Проверяем на июле, каждый записан один раз
learn_part = balanced[balanced.published_at < "2027-07-01"]
test_part = listings[listings.published_at >= "2027-07-01"]

fraud_model = DecisionTreeClassifier(random_state=0).fit(learn_part[COLUMNS], learn_part.fraud)
result = test_part.assign(marked=fraud_model.predict(test_part[COLUMNS]) == 1)
score("дерево агента", result.marked, result.fraud)
