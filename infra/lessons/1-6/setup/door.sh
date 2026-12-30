# nginx поднимется на исправных настройках и с сертификатом, срок которого вышел вчера.
sed 's/%NAME%/uborka.gavan.example/g' /etc/gavan/gavan.conf.shablon >/etc/nginx/conf.d/gavan.conf
GAVAN_CERT_SINCE='91 days ago' GAVAN_CERT_DAYS=-1 gavan-cert issue uborka.gavan.example >/dev/null
systemctl enable -q gavan-site.timer
