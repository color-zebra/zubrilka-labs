def phone_blocked(table):
    return table.phone_blocked_at < table.published_at  # ←


def prepare(table):
    return table.assign(phone=phone_blocked(table).astype(int))


COLUMNS = ["cheap", "account_days", "photos", "phone"]
model, threshold = learn(train, COLUMNS, prepare)
score("июль, запись сегодня     ", model, threshold, prepare(july))
score("июль, в минуту публикации", model, threshold, prepare(as_published(july)))
