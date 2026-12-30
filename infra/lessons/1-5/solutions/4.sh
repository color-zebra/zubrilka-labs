# на door
# Личные страницы больше не попадают в раздел с памятью: их обслуживает общий location /
sudo sed -i 's#location ~ ^/(photos|my)/ {#location ~ ^/photos/ {#' /etc/nginx/conf.d/gavan.conf
sudo nginx -t
sudo systemctl reload nginx
