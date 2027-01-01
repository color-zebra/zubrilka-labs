#!/bin/bash
# Живая база: создаёт папку с данными один раз и дальше только запускает. Папка пропала — сама новую не заводит.
set -e
main=/data/main
mkdir -p /copies/wal
if [ ! -e /data/.made ]; then
  rm -rf $main
  initdb -D $main -A trust -U duty --locale=C.UTF-8 >/dev/null
  cat >>$main/postgresql.conf <<C
listen_addresses = '*'
unix_socket_directories = '/tmp'
shared_buffers = 32MB
max_wal_size = 256MB
wal_keep_size = 0
log_line_prefix = '%m '
# Непрерывный журнал: каждый заполненный кусок уходит к копиям.
archive_mode = on
archive_command = 'test ! -f /copies/wal/%f && cp %p /copies/wal/%f'
C
  cat >>$main/pg_hba.conf <<C
host all all all trust
host replication all all trust
C
  echo "create database breakfast" | postgres --single -D $main postgres >/dev/null
  touch /data/.made
fi
if [ ! -e $main/PG_VERSION ]; then echo "Папки с данными нет: $main"; exit 1; fi
exec postgres -D $main
