"""Объявления для уроков о мошенниках."""
import pandas as pd

from .world import DATA


def _read(name):
    table = pd.read_csv(DATA / name, parse_dates=["published_at", "phone_blocked_at"])
    # Насколько цена ниже обычной: 0.3 — на 30 % дешевле похожих, минус — дороже.
    table["cheap"] = 1 - table.price / table.typical_price
    return table


def as_published(table):
    """Те же объявления, какими сайт видел их в минуту публикации: о блокировках, которые случились позже, никто ещё не знал."""
    return table.assign(phone_blocked_at=table.phone_blocked_at.where(table.phone_blocked_at < table.published_at))
