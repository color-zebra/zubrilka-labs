# Вечером в шаблоне опечатались. Ночью файл собрали, сертификат продлили, а nginx отказался читать и работает на старом.
sed -i 's/proxy_set_header/proxy_set_heder/' /etc/gavan/gavan.conf.shablon
systemctl start gavan-site 2>/dev/null
systemctl start gavan-cert 2>/dev/null
exit 0
