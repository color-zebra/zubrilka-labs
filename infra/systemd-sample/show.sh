#!/bin/bash
# Каждый снятый файл — отдельным примечанием к заданию.
for f in $1; do
  text=$(head -c 12000 "$f" | sed 's/%/%25/g' | awk '{printf "%s%%0A", $0}')
  echo "::notice title=$(basename "$f")::$text"
done
