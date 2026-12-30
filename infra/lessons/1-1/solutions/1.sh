# на app
sudo sed -i 's/^HOST=.*/HOST=0.0.0.0/' /home/anton/uborka/uborka.env
sudo systemctl stop uborka
sudo systemctl restart uborka-new
