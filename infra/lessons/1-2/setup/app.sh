# Папку января завели заранее, под root, и положили туда два пробных снимка.
mkdir -m 755 /var/uborka/foto/2033-01
for room in 13 17; do photo /var/uborka/foto/2033-01/$room-proba.jpg 40; done
chmod 644 /var/uborka/foto/2033-01/*.jpg
(cd /var/uborka/foto && find . -name '*.jpg' -exec sha256sum {} +) >/var/lib/lab/photos.sha
printf 'logrotate state -- version 2\n"/var/uborka/log/uborka.log" %s\n' "$(date -d yesterday +%Y-%-m-%-d-0:0:0)" >/var/lib/logrotate/status
chmod 640 /var/lib/logrotate/status
