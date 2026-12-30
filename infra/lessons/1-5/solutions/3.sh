# на door
# Долгий срок — только отчёту. Раздел с «=» относится к одному этому адресу
sudo sed -i 's|^  location / {|  location = /report {\n    proxy_pass http://uborka;\n    proxy_read_timeout 60s;\n  }\n\n&|' /etc/nginx/conf.d/gavan.conf
sudo nginx -t
sudo systemctl reload nginx
