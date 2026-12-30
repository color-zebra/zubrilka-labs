#!/bin/bash
# Снимает на машине раннера, как отвечает настоящий systemd. По этим образцам сверяется заменитель в лаборатории.
out=$1; mkdir -p "$out"
say() { echo "\$ $*"; "$@" 2>&1; echo "[код $?]"; }

node --version >"$out/00-versions"; systemctl --version | head -1 >>"$out/00-versions"; uname -rm >>"$out/00-versions"

sudo useradd -m -s /bin/bash deploy
sudo tee /srv/intake.mjs >/dev/null <<'JS'
import http from 'node:http'
http.createServer((q, r) => r.end('жив\n')).listen(4200, '127.0.0.1', () => console.log('слушаю 4200'))
process.on('SIGTERM', () => { console.log('дописываю две фотографии'); setTimeout(() => process.exit(0), 300) })
JS
NODE=$(command -v node); sudo cp "$NODE" /usr/local/bin/node-lab
sudo tee /etc/systemd/system/intake.service >/dev/null <<UNIT
[Unit]
Description=Приём фотографий

[Service]
ExecStart=/usr/local/bin/node-lab /srv/intake.mjs
User=deploy
Restart=on-failure

[Install]
WantedBy=multi-user.target
UNIT

# Забытый ручной процесс: вход по SSH, запуск в фоне, выход.
ssh-keygen -q -t ed25519 -N '' -f /tmp/k
sudo install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
sudo install -m 600 -o deploy -g deploy /tmp/k.pub /home/deploy/.ssh/authorized_keys
sudo systemctl start ssh
ssh -i /tmp/k -o StrictHostKeyChecking=no deploy@localhost \
  'nohup /usr/local/bin/node-lab /srv/intake.mjs >/dev/null 2>&1 </dev/null & sleep 1' 2>&1
sleep 2

{ say sudo systemctl daemon-reload; say sudo systemctl enable intake; say sudo systemctl restart intake; sleep 5
  say systemctl status intake --no-pager; } >"$out/01-failed"
sudo journalctl -u intake -n 20 --no-pager >"$out/02-journal"
{ say sudo ss -ltnp 'sport = :4200'
  PID=$(sudo ss -ltnpH 'sport = :4200' | grep -oP 'pid=\K\d+'); say systemctl status "$PID" --no-pager; say sudo kill "$PID"; } >"$out/03-stranger"
sleep 1
{ sudo systemctl reset-failed intake; say sudo systemctl restart intake; sleep 4; say systemctl status intake --no-pager
  say systemctl is-active intake; say systemctl is-enabled intake; } >"$out/04-running"
{ say sudo systemctl stop intake; say systemctl status intake --no-pager; say sudo systemctl disable intake; say systemctl status intake --no-pager -n 0
  say systemctl status нет-такой --no-pager; say sudo systemctl start нет-такой; sudo journalctl -u intake -n 6 --no-pager; } >"$out/05-stopped"

# Падает не сразу: круг с running.
sudo tee /etc/systemd/system/meteo.service >/dev/null <<'UNIT'
[Unit]
Description=Сбор показаний

[Service]
ExecStart=/bin/bash -c 'sleep 3; exit 1'
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
{ sudo systemctl daemon-reload; sudo systemctl start meteo; sleep 1; say systemctl status meteo --no-pager; sleep 3.5; say systemctl status meteo --no-pager; sudo systemctl stop meteo; } >"$out/06-loop"

# Предел памяти: кого убьют.
{ sudo systemd-run --unit=archive -p MemoryMax=100M -p MemorySwapMax=0 -p IOSchedulingClass=idle /usr/local/bin/node-lab -e 'const a=[];setInterval(()=>a.push(Buffer.alloc(2e7,1)),50)' 2>&1
  sleep 6; say systemctl status archive --no-pager; sudo journalctl -k --no-pager | grep -iE 'killed process|out of memory' | tail -3; } >"$out/07-oom"

# Память и очередь к диску.
{ cat /sys/block/*/queue/scheduler | sort | uniq -c; free -h; uptime; nproc
  sudo fallocate -l 3G /big; sudo dd if=/dev/urandom of=/big bs=4M count=700 conv=fsync 2>&1 | tail -1
  for i in $(seq 0 7); do sudo bash -c "while :; do dd if=/big of=/dev/null bs=64k iflag=direct skip=\$((RANDOM%20000)) count=2000 2>/dev/null; done" & done
  sleep 4; echo '-- восемь читают с диска'; vmstat 1 6; uptime; sudo pkill -f 'if=/big'
  sleep 1; for i in $(seq 0 15); do timeout 6 bash -c 'while :; do :; done' & done
  sleep 1; echo '-- шестнадцать считают'; vmstat 1 4; top -b -n1 -o %MEM | head -10; } >"$out/08-load" 2>&1
exit 0
