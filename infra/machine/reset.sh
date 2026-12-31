#!/bin/bash
# Возвращает машину к началу урока: reset.sh <урок>. Запускает его команда lab, под root, через свой вход.
set -e
lesson=$1
lab=/usr/lib/lab
role=$(hostname)
net=$(hostname -I | cut -d. -f1-3)

systemctl stop 'uborka*' 'kody*' 'ekran*' nginx nsd 2>/dev/null || true
for dir in etc home srv opt root var/log/nginx var/lib/logrotate; do
  rsync -a --delete --exclude=/hosts --exclude=/hostname --exclude=/resolv.conf --exclude=/machine-id /usr/lib/pristine/$dir/ /$dir/
done
# То, что ученик сложил мимо этих папок: копии во временных папках и свои команды.
find /tmp /var/tmp -mindepth 1 -not -path '*/systemd-private-*' -delete
find /usr/local/bin /usr/local/sbin -mindepth 1 -newer /usr/lib/pristine -delete
mkdir -p /var/lib/lab
journalctl -q --rotate && journalctl -q --vacuum-time=1s

# Кладёт файлы урока поверх нетронутых. В файлах *.tmpl вместо @NET@ подставляется сеть лаборатории.
overlay() {
  [ -d "$1" ] || return 0
  rsync -r --chown=root:root --chmod=D755,F644 --exclude='*.tmpl' "$1/" /
  (cd "$1" && find . -name '*.tmpl') | while read -r file; do
    sed "s/@NET@/$net/g" "$1/$file" >"/${file%.tmpl}"
  done
}

# Маленький «снимок»: начало настоящего JPEG и случайные байты. Размер — в килобайтах.
photo() {
  { printf '\xff\xd8\xff\xe0'; head -c "$2"000 /dev/urandom; } >"$1"
}

# Прежние снимки «Уборки» и их отпечатки: по ним проверка узнаёт, что ни один не пропал.
seed_photos() {
  find /var/uborka -mindepth 1 -delete
  mkdir -p /var/uborka/foto /var/uborka/log
  for month in 2032-10 2032-11 2032-12; do
    mkdir /var/uborka/foto/$month
    for room in 11 13 17 22 26 31 34 38; do photo /var/uborka/foto/$month/$room-$((RANDOM + 10000)).jpg 40; done
  done
  for room in 11 17 22; do echo "2032-12-05T09:14:07.120Z $room - 1"; done >/var/uborka/otmetki.log
  own_photos uborka
}

# Чьи данные «Уборки»: own_photos <учётная запись>
own_photos() {
  chown -R "$1:$1" /var/uborka/foto /var/uborka/log /var/uborka/otmetki.log
  chmod 755 /var/uborka/foto /var/uborka/log
  chmod 750 /var/uborka/foto/*
  chmod 640 /var/uborka/foto/*/*.jpg /var/uborka/otmetki.log
  chown root:root /var/uborka
  chmod 755 /var/uborka
  # Отметка «урок открыт»: после docker compose stop этот том пустеет.
  echo "$lesson" >/var/uborka/.urok
  (cd /var/uborka/foto && find . -name '*.jpg' -exec sha256sum {} +) >/var/lib/lab/photos.sha
}

overlay $lab/base/$role
overlay $lab/lessons/$lesson/files/$role
. $lab/base/$role/setup.sh
[ ! -f $lab/lessons/$lesson/setup/$role.sh ] || . $lab/lessons/$lesson/setup/$role.sh
echo "$lesson" >/var/lib/lab/lesson
systemctl daemon-reload
systemctl reset-failed
