#!/bin/sh
# Собирает настройки nginx из шаблона. Запускается каждую ночь, таймером gavan-site.timer.
sed 's/%NAME%/uborka.gavan.example/g' /etc/gavan/gavan.conf.shablon >/etc/nginx/conf.d/gavan.conf
systemctl reload nginx
