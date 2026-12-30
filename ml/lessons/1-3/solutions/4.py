december = open_test(advise)
fresh = december[~december.id.isin(train.id)]  # ←
miss = (fresh.price - fresh.guess).abs()
final_all = miss.mean()
final_old = miss[fresh.year < 1960].mean()  # ←
final_rest = miss[fresh.year >= 1960].mean()  # ←

print("все:", final_all, " старые:", final_old, " остальные:", final_rest)
