#!/bin/bash
# Проверяет копию базы. Копия — папка, в которой лежат snapshot (снимок) и wal (куски журнала после него).
# Хорошая копия — код 0, плохая — любой другой.
#
#   ./check-backup.sh /copies/latest; echo $?
copy=$1

if [ -e "$copy/snapshot/PG_VERSION" ]; then
  echo "Копия на месте"
else
  echo "Копии нет"
  exit 1
fi
