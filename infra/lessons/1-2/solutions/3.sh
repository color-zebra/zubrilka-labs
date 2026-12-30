# на app
# Хозяин — программа; группе только читать, остальным ничего. X даёт вход в папку, а снимки программами не делает
sudo chown -R uborka:uborka /var/uborka/foto/2033-01
sudo chmod -R u=rwX,g=rX,o= /var/uborka/foto/2033-01
