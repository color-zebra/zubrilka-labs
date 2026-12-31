# на names
sudo sed -i 's/^rechnaya .*/rechnaya 5 IN A 10.77.0.20/' /etc/nsd/gavan.example.zone
sudo nsd-checkzone gavan.example /etc/nsd/gavan.example.zone
sudo systemctl reload nsd
# на laptop
# Прежний срок — две минуты: столько старую запись ещё могут помнить
sleep 120
lab phones
