# Новая машина: программа и nginx стоят и работают, данных ещё нет.
overlay $lab/base/app
install -D -m 644 -t /srv/uborka $lab/uborka/server.mjs
echo 31 >/srv/uborka/BUILD
mkdir -p /var/uborka
find /var/uborka -mindepth 1 -delete
install -d -o uborka -g uborka /var/uborka /var/uborka/foto /var/uborka/log
unlink /etc/systemd/system/kody.service
systemctl enable -q uborka nginx
