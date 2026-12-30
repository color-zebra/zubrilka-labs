# на app
# Сначала перенести всё, что уже есть
sudo rsync -a --rsync-path='sudo rsync' /var/uborka/foto /var/uborka/otmetki.log new:/var/uborka/
# Потом отправлять всех гостей старой машины на новую
sudo sed -i 's|proxy_pass .*|proxy_pass http://new:4200;|' /etc/nginx/conf.d/gavan.conf
sudo nginx -t
sudo systemctl reload nginx
sleep 1
# И донести то, что успели прислать между этими шагами
sudo rsync -a --ignore-existing --rsync-path='sudo rsync' /var/uborka/foto new:/var/uborka/
