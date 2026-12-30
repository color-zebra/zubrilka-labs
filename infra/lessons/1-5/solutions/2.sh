# на door
# Чтение повторяем и после обрыва, и после ошибки 500. Отметки (POST) nginx сам не повторяет, пока не скажут non_idempotent
sudo sed -i 's/proxy_next_upstream off;/proxy_next_upstream error timeout http_500;/' /etc/nginx/conf.d/gavan.conf
sudo nginx -t
sudo systemctl reload nginx
