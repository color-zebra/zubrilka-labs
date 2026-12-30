# Ключ сайта открыт всем на машине, и рядом с настройками nginx лежит забытая копия.
live=/etc/gavan-cert/live/uborka.gavan.example
chmod 644 $live/privkey.pem
install -m 644 $live/privkey.pem /etc/nginx/uborka.key.old
