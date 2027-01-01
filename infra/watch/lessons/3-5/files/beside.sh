#!/bin/bash
# Поднимает копию базы рядом с живой. Живая остаётся на порту 5432, копия работает здесь же, в терминале, на порту 5433.
#
#   ./beside.sh
#   psql -h localhost -p 5433
set -e
side=~/side
snapshot=/copies/snapshots/$(ls /copies/snapshots | tail -1)
moment=$(grep -v '^#' moment.txt | head -1)

# Прошлая попытка больше не нужна.
pg_ctl -D $side -m immediate stop >/dev/null 2>&1 || true
rm -rf $side
cp -a "$snapshot" $side

cat >>$side/postgresql.conf <<C
port = 5433
listen_addresses = 'localhost'
C

pg_ctl -D $side -l ~/side.log -w start || { tail -5 ~/side.log; exit 1; }
