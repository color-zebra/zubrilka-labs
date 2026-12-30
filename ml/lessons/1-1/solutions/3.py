miss = (new.price - new.hint).abs()  # ←
miss_old = miss[new.year < 1960].mean()  # ← среднее в старых домах
miss_rest = miss[new.year >= 1960].mean()  # ← среднее в остальных

print("все:", round(miss.mean()), " старые:", miss_old, " остальные:", miss_rest)
