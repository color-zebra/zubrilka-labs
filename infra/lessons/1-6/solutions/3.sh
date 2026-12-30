# на door
# Готовый файл каждую ночь собирают заново. Чинить надо то, из чего его собирают
sudo sed -i -e 's/proxy_set_heder/proxy_set_header/' -e 's/client_max_body_size .*/client_max_body_size 20m;/' /etc/gavan/gavan.conf.shablon
sudo systemctl start gavan-site
sudo nginx -t
