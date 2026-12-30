# «Уборка» и соседняя программа.
install -D -m 644 -t /srv/uborka /usr/lib/lab/uborka/server.mjs
echo 31 >/srv/uborka/BUILD
install -D -m 644 -t /srv/kody /usr/lib/lab/uborka/kody.mjs
systemctl enable -q uborka kody
seed_photos
