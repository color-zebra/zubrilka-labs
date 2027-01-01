#!/bin/bash
# Живая база: создаёт папку с данными один раз и дальше только запускает. Папка пропала — сама новую не заводит.
set -e
main=/data/main
mkdir -p /copies/wal
if [ ! -e /data/.made ]; then
  rm -rf $main
  # Куски журнала — по мегабайту, а не по шестнадцать, как обычно: в лаборатории их много, а данных мало.
  initdb -D $main -A trust -U duty --locale=C.UTF-8 --wal-segsize=1 >/dev/null
  cat >>$main/postgresql.conf <<C
listen_addresses = '*'
unix_socket_directories = '/tmp'
shared_buffers = 32MB
max_wal_size = 64MB
min_wal_size = 5MB
wal_keep_size = 0
# Не ждём, пока диск подтвердит запись: лаборатории так быстрее. Настоящей базе нельзя, при сбое питания она испортится.
fsync = off
# Каждая команда, которая меняет данные, попадает в журнал сервера. Время там — по поясу «Ключа», +03.
log_statement = mod
log_line_prefix = '%m '
log_timezone = 'Etc/GMT-3'
timezone = 'UTC'
log_checkpoints = off
# Непрерывный журнал: каждый заполненный кусок уходит к копиям, а неполный — не позже чем через десять секунд.
archive_mode = on
archive_timeout = 10s
# После неудачного восстановления можно начать сначала: база идёт по той истории, с которой сделан снимок.
recovery_target_timeline = 'current'
archive_command = 'test ! -f /copies/wal/%f && cp %p /copies/wal/%f'
C
  cat >>$main/pg_hba.conf <<C
host all all all trust
host replication all all trust
C
  echo "create database breakfast" | postgres --single -D $main postgres >/dev/null
  touch /data/.made
fi
if [ ! -e $main/PG_VERSION ]; then echo "Папки с данными нет: $main" >&2; exit 1; fi
exec postgres -D $main
