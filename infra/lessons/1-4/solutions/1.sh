# на door
# fullchain.pem — сертификат сайта и сертификат помощника в одном файле
sudo sed -i 's|live/uborka.gavan.example/c[a-z]*.pem|live/uborka.gavan.example/fullchain.pem|' /etc/nginx/conf.d/gavan.conf
sudo nginx -t
sudo systemctl reload nginx
