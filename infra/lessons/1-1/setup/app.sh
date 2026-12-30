# Новую версию Антон держал у себя дома и запускал руками. Свет выключили, поднялась старая: она включена.
useradd -M -u 1001 -s /bin/bash -c 'Антон' anton
find /srv/uborka /etc/uborka -delete
install -m 644 -t /opt/uborka -D /usr/lib/lab/uborka/server.mjs
echo 12 >/opt/uborka/BUILD
cp /opt/uborka/server.mjs /home/anton/uborka/
echo 31 >/home/anton/uborka/BUILD
chown -R anton:anton /home/anton
chmod 755 /home/anton
chmod 600 /home/anton/.bash_history
own_photos anton
