def advise(table):
    hint = table.join(hints, on=["district", "rooms"]).hint
    guess = pd.Series(tree.predict(features(table)), index=table.index)
    return guess.where(table.year < 1960, hint)  # ←


print("средний промах совета:", round((valid.price - advise(valid)).abs().mean()), "₽")
