#!/bin/bash
# Возвращает стёртые заказы «Тополя» из копии на порту 5433 в живую базу.
set -e
# Заказы из копии кладём в живую базу отдельной таблицей: настоящих заказов это не касается.
psql -q -c 'drop table if exists old_orders' -c 'create table old_orders (like orders)'
psql -h localhost -p 5433 -c "copy (select * from orders where customer = 'topol') to stdout" | psql -q -c 'copy old_orders from stdin'

psql -v ON_ERROR_STOP=1 <<'SQL'
begin;
-- Здесь не хватает переноса из old_orders в orders.
commit;
SQL
