# на app
# Программу — в общую папку, хозяин файлов — root: сама себя она не перепишет
sudo mkdir -p /srv/uborka
sudo cp -r /home/anton/uborka/. /srv/uborka/
# Данные — служебной учётной записи, она на машине уже есть
sudo chown -R uborka:uborka /var/uborka/foto /var/uborka/log /var/uborka/otmetki.log
# Служба: новая папка, новые настройки, новое имя
sudo sed -i 's|/home/anton/uborka|/srv/uborka|; s/^User=.*/User=uborka/' /etc/systemd/system/uborka-new.service
sudo systemctl daemon-reload
sudo systemctl restart uborka-new
