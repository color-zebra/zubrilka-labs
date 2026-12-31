# на names
sudo sed -i 's/^rechnaya .*/rechnaya 5 IN A 10.77.0.30/' /etc/nsd/gavan.example.zone
sudo nsd-checkzone gavan.example /etc/nsd/gavan.example.zone
sudo systemctl reload nsd
# на laptop
# Срок — пять секунд. После него старый адрес забыли и телефоны, и посредник
sleep 6
lab phones
