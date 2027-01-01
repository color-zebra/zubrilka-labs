#!/bin/bash
# Снимок базы. Запускается каждую ночь. Журнал уезжает в /copies/wal сам, здесь о нём думать не нужно.
#
#   ./backup.sh
snapshots=/copies/snapshots
new=$snapshots/$(date +%Y-%m-%d_%H-%M-%S)
draft=/tmp/snapshot

# Старые снимки занимают место.
rm -rf $snapshots/*
rm -rf $draft
pg_basebackup -D $draft -c fast

# Большие файлы не берём: это журнал, он копируется отдельно.
mkdir -p $new
cd $draft
find . \( -type d -o -size -2000k \) -print0 | tar -cf - --no-recursion --null -T - | tar -xf - -C $new

echo "Снимок готов: $new"
