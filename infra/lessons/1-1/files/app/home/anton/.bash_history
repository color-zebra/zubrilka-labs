cd ~/uborka
nano uborka.env
sudo nano /etc/systemd/system/uborka-new.service
sudo systemctl daemon-reload
sudo systemctl stop uborka
HOST=0.0.0.0 PORT=4200 DATA=/var/uborka FLOORS=3 nohup node server.mjs &
curl -s localhost:4200/health
exit
