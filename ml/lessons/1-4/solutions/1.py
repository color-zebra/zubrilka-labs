def precision(marked, fraud):
    caught = (marked & fraud).sum()  # помечен и при этом мошенник
    if marked.sum() == 0:  # ←
        return 0  # ←
    return caught / marked.sum()  # ←


def recall(marked, fraud):
    caught = (marked & fraud).sum()
    return caught / fraud.sum()  # ←


# Проба: пометим всех, кто просит на треть меньше обычного.
rule = valid.cheap > 0.33
print("помечено", rule.sum(), " точность", precision(rule, valid.fraud == 1), " полнота", recall(rule, valid.fraud == 1))
