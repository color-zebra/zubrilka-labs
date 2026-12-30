# на names
sudo tee /srv/storozh/storozh.sh >/dev/null <<'END'
#!/bin/bash
name=uborka.gavan.example
# checkend отвечает «нет» и когда осталось мало, и когда сертификата не принесли: оба случая — тревога
if ! timeout 10 openssl s_client -connect $name:443 -servername $name </dev/null 2>/dev/null |
  openssl x509 -noout -checkend $((14 * 86400)) >/dev/null 2>&1; then
  trevoga "$name: сертификату осталось меньше 14 дней или сайт не отвечает"
fi
END
# Проверить, не дожидаясь ночи
sudo systemctl start storozh
