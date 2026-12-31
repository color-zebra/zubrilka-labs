# на names
# Два адреса у одного имени, а на .30 давно никого
sudo sed -i '/^uborka.*\.30$/d' /etc/nsd/gavan.example.zone
sudo nsd-checkzone gavan.example /etc/nsd/gavan.example.zone
sudo systemctl reload nsd
