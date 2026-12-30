#!/bin/bash
# Снимок машины перед проверкой, которая что-то ломает, и возврат к нему: snapshot.sh save | restore
set -e
snap=/var/lib/lab/snap
mkdir -p $snap
for dir in etc home srv opt root var/lib/logrotate var/uborka; do
  [ -d /$dir ] || continue
  mkdir -p $snap/$dir
  if [ "$1" = save ]; then from=/$dir to=$snap/$dir; else from=$snap/$dir to=/$dir; fi
  rsync -a --delete --exclude=/hosts --exclude=/hostname --exclude=/resolv.conf $from/ $to/
done
