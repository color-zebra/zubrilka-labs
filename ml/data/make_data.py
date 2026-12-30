"""Придумывает данные практикума. Готовые файлы лежат рядом, запускать скрипт ученику не нужно.

python make_data.py            пересоздать файлы
python make_data.py --check    сравнить готовые файлы с тем, что получается сейчас
"""
import io
import sys
from pathlib import Path

import numpy as np
import pandas as pd

import texts

HERE = Path(__file__).parent
DISTRICTS = {"Вокзальный": -9000, "Заречный": -4000, "Северный": 500, "Парковый": 5000, "Центральный": 10000}
ROOM_PRICE = {1: 44000, 2: 58000, 3: 76000}
ROOM_AREA = {1: 37, 2: 52, 3: 74}
PRICE_SEED, FRAUD_SEED, HIDDEN_PRICE_SEED, HIDDEN_FRAUD_SEED = 1, 6, 101, 106


# --- Сданные квартиры -------------------------------------------------------------------------------------------

def make_flats(seed, months, per_month=1500):
    rng = np.random.default_rng(seed)
    count = months * per_month
    district = rng.choice(list(DISTRICTS), count)
    rooms = rng.choice([1, 2, 3], count, p=[0.42, 0.38, 0.2])
    middle = pd.Series(rooms).map(ROOM_AREA).to_numpy()
    area = np.round(rng.normal(middle, np.select([rooms == 1, rooms == 2], [5, 6], 8))).clip(20, 110).astype(int)
    # Каждый пятый дом построен до 1960 года.
    old = rng.random(count) < 0.2
    year = np.where(old, rng.integers(1905, 1960, count), rng.integers(1960, 2028, count))
    floor = np.where(old, rng.integers(1, 6, count), rng.integers(1, 18, count))
    metro = rng.integers(2, 26, count)
    price = pd.Series(district).map(DISTRICTS).to_numpy() + pd.Series(rooms).map(ROOM_PRICE).to_numpy() + 60.0 * (area - middle)
    # Старый дом у метро стоит почти как новый, а далеко от метро и высоко без лифта — намного дешевле.
    price -= np.where(old, 4000 + 800 * np.clip(metro - 8, 0, None) + 3300 * np.clip(floor - 3, 0, None), 0)
    usual = price.copy()
    # Остального мы не знаем: ремонт, вид из окна, характер хозяина. Изредка промах бывает очень большим.
    price += rng.standard_t(3, count) * np.where(old, 5000, 3400)
    flats = pd.DataFrame({
        "id": 1001 + rng.permutation(count), "month": np.repeat(np.arange(1, months + 1), per_month), "district": district, "rooms": rooms,
        "area": area, "year": year, "floor": floor, "metro": metro, "price": ((price / 500).round() * 500).clip(12000, None).astype(int),
        "usual": usual,  # цена без случайностей: в файлы не попадает, по ней считаем дни на сайте
    })
    return flats.sort_values(["month", "id"], ignore_index=True)


def make_days(flats, seed):
    """Сколько дней объявление провисело на сайте: за дорогую для своего вида квартиру берутся дольше."""
    rng = np.random.default_rng(seed)
    days = 14 + 60 * (flats.price / flats.usual - 1) + rng.normal(0, 4, len(flats))
    return pd.DataFrame({"id": flats.id, "days_online": days.round().clip(1, None).astype(int)})


def add_repeats(flats, seed, per_month=500):
    """Та же квартира сдана ещё раз: первые жильцы съехали. Цена почти прежняя."""
    rng = np.random.default_rng(seed)
    earlier = flats[flats.month <= 6]
    again = earlier.iloc[rng.choice(len(earlier), 2 * per_month, replace=False)].copy()
    again["month"] = np.repeat([11, 12], per_month)
    again["price"] += (rng.normal(0, 1700, len(again)) / 500).round().astype(int) * 500
    return pd.concat([flats, again]).sort_values(["month", "id"], ignore_index=True)


# --- Объявления и мошенники -------------------------------------------------------------------------------------

def make_listings(rng, start, days, count=6000, scammers=120, with_text=True):
    """Один месяц объявлений. Мошенников ровно столько, сколько сказано."""
    fraud = np.zeros(count, bool)
    fraud[rng.choice(count, scammers, replace=False)] = True
    either = lambda if_fraud, if_honest: np.where(fraud, if_fraud, if_honest)
    published = pd.Timestamp(start) + pd.to_timedelta(np.sort(rng.integers(0, days * 24 * 60, count)), unit="min")
    district = rng.choice(["Вокзальный", "Заречный", "Северный", "Парковый", "Центральный"], count, p=[0.2, 0.15, 0.25, 0.2, 0.2])
    rooms = rng.choice([1, 2, 3], count, p=[0.42, 0.38, 0.2])
    area = np.round(rng.normal(pd.Series(rooms).map(ROOM_AREA), 6)).clip(18, 110).astype(int)
    typical = pd.Series(district).map(DISTRICTS).to_numpy() + pd.Series(rooms).map(ROOM_PRICE).to_numpy()
    ratio = either(rng.normal(0.80, 0.17, count), rng.normal(1.0, 0.15, count)).clip(0.3, 1.9)
    account_days = np.round(either(rng.exponential(120, count), rng.exponential(420, count))).astype(int)
    photos = np.round(either(rng.normal(6.5, 3, count), rng.normal(9, 3.5, count))).clip(1, 20).astype(int)
    asks = either(rng.random(count) < 0.66, rng.random(count) < 0.02)
    messenger = either(rng.random(count) < 0.30, rng.random(count) < 0.06)
    # Телефон попал в чёрный список до публикации — это признак. После — уже следствие проверки этого объявления.
    before = either(rng.random(count) < 0.12, rng.random(count) < 0.003)
    long_ago = published - pd.to_timedelta(rng.integers(60, 200 * 24 * 60, count), unit="min")
    soon_after = published + pd.to_timedelta(rng.integers(20, 12 * 24 * 60, count), unit="min")
    blocked = pd.Series(np.where(before, long_ago, soon_after)).where(before | fraud)
    table = pd.DataFrame({
        "published_at": published, "district": district, "rooms": rooms, "area": area, "price": (typical * ratio / 500).round().astype(int) * 500,
        "typical_price": typical, "account_days": account_days, "photos": photos, "phone_blocked_at": blocked, "fraud": fraud.astype(int),
    })
    if with_text:
        table["text"] = [texts.write(rng, *row) for row in zip(rooms, area, table.price, asks, messenger)]
    return table.assign(asks=asks, before=before)


def make_reviewed(seed):
    """Два месяца, которые просмотрели целиком: каждый мошенник найден."""
    rng = np.random.default_rng(seed)
    return pd.concat([make_listings(rng, "2027-06-01", 30), make_listings(rng, "2027-07-01", 31)], ignore_index=True)


def make_old_answers(seed):
    """Четыре прошлых месяца: ответ есть, только если модератор открывал объявление. Остальные записаны честными."""
    rng = np.random.default_rng(seed + 1000)
    months = [("2027-02-01", 28), ("2027-03-01", 31), ("2027-04-01", 30), ("2027-05-01", 31)]
    table = pd.concat([make_listings(rng, start, days, with_text=False) for start, days in months], ignore_index=True)
    cheap = 1 - table.price / table.typical_price
    signs = (cheap > 0.35).astype(int) + (table.account_days < 14) + table.before + table.asks
    opened = (signs >= 1) & (rng.random(len(table)) < 0.45)
    # В феврале и марте в Заречном ловили шайку и открывали там всё подряд.
    opened |= (table.district == "Заречный") & (table.published_at < "2027-04-01")
    table["fraud"] = table.fraud * opened.astype(int)
    table["phone_blocked_at"] = table.phone_blocked_at.where(table.before | (table.fraud == 1))
    return table


def make_hidden_listings(seed, months=4):
    rng = np.random.default_rng(seed)
    return pd.concat([make_listings(rng, f"2027-{8 + i:02}-01", 30, with_text=False).assign(month=i + 1) for i in range(months)], ignore_index=True)


def finish(table, first_id):
    table = table.drop(columns=["asks", "before"])
    for column in ("published_at", "phone_blocked_at"):
        table[column] = table[column].dt.strftime("%Y-%m-%d %H:%M")
    table.insert(0, "id", first_id + np.arange(len(table)))
    return table


def build():
    flats = make_flats(PRICE_SEED, 12)
    days, flats = make_days(flats, PRICE_SEED + 70), flats.drop(columns="usual")
    return {
        "flats.csv": flats,
        "days_online.csv": days,
        "rentals.csv": add_repeats(flats, PRICE_SEED + 50),
        "listings.csv": finish(make_reviewed(FRAUD_SEED), 40001),
        "old_answers.csv": finish(make_old_answers(FRAUD_SEED), 10001),
        "hidden/flats.csv": make_flats(HIDDEN_PRICE_SEED, 3).drop(columns="usual").assign(id=lambda flats: flats.id + 50000),
        "hidden/listings.csv": finish(make_hidden_listings(HIDDEN_FRAUD_SEED), 60001),
    }


if __name__ == "__main__":
    different = 0
    for name, table in build().items():
        buffer = io.StringIO()
        table.to_csv(buffer, index=False, lineterminator="\n")
        path = HERE / name
        if "--check" in sys.argv:
            same = path.exists() and path.read_text(encoding="utf-8") == buffer.getvalue()
            different += not same
            print(f"{name}: {'совпадает' if same else 'РАЗЛИЧАЕТСЯ'}")
        else:
            path.parent.mkdir(exist_ok=True)
            path.write_text(buffer.getvalue(), encoding="utf-8", newline="\n")
            print(f"{name}: {len(table)} строк, {path.stat().st_size / 1e6:.1f} МБ")
    sys.exit(1 if different else 0)
