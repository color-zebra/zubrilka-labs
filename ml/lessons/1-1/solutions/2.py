similar = ["district", "rooms"]  # ←
hints = past.groupby(similar).price.median()  # ←

print(hints.head(6))
