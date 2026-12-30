#!/bin/bash
# Ноутбук дежурного: ключи для входа на машины и посредник имён.
for name in duty control; do
  [ -f /keys/$name ] && continue
  sudo ssh-keygen -q -t ed25519 -N '' -C "$name@laptop" -f /keys/$name
  sudo chown duty:duty /keys/$name
done
sudo bash /usr/lib/lab/machine/ca.sh
# Ноутбук верит главному сертификату лаборатории, как телефон — своему списку центров. curl здесь ведёт себя как приложение.
sudo install -m 644 /keys/ca/root.crt /usr/local/share/ca-certificates/gavan-root.crt
sudo update-ca-certificates >/dev/null 2>&1
sed "s/@NET@/$LAB_NET/g" /usr/lib/lab/machine/unbound.conf | sudo tee /etc/unbound/unbound.conf >/dev/null
echo 'Ноутбук готов. Войти: docker compose exec laptop bash'
exec sudo unbound -d -p -c /etc/unbound/unbound.conf
