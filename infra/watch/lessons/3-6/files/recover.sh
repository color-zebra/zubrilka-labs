#!/bin/bash
# Поднимает живую базу из копии. Останавливают и запускают её командами base stop и base start.
#
#   ./recover.sh
set -e
base stop
rm -rf /data/main

# Ночной файл: данные строка за строкой, как их выгрузила pg_dump в четыре утра.
initdb -D /data/main -A trust -U duty --locale=C.UTF-8 --wal-segsize=1 >/dev/null
cp /copies/nightly/postgresql.conf /copies/nightly/pg_hba.conf /data/main/
base start
createdb breakfast
psql -q -v ON_ERROR_STOP=1 -f /copies/nightly/breakfast.sql >/dev/null
