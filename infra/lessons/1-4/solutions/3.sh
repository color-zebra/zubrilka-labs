# на door
sudo tee /etc/gavan-cert/hooks/nginx >/dev/null <<'END'
#!/bin/sh
systemctl reload nginx
END
# Без права на запуск файл молча пропустят
sudo chmod +x /etc/gavan-cert/hooks/nginx
