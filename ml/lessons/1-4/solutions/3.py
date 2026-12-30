threshold = 0.1  # ←

for t in [0.5, 0.3, 0.2, 0.05, threshold]:
    marked = chance >= t
    exact, full = precision(marked, valid.fraud == 1), recall(marked, valid.fraud == 1)
    print(f"порог {t}: помечено {marked.sum()}, точность {exact:.0%}, полнота {full:.0%}")
