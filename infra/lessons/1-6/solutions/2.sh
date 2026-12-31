# на door
# Предел на входе. Прочитать новое nginx откажется, пока в файле опечатка: её называет nginx -t
sudo sed -i -e 's/proxy_set_heder/proxy_set_header/' -e 's/client_max_body_size .*/client_max_body_size 20m;/' /etc/nginx/conf.d/gavan.conf
sudo nginx -t
sudo systemctl reload nginx
# на app
# И предел у самой программы, чуть меньше: тогда об отказе человеку расскажет она
sudo sed -i 's/^MAX_PHOTO_MB=.*/MAX_PHOTO_MB=16/' /etc/uborka/uborka.env
sudo systemctl restart uborka
