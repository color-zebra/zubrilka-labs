#!/bin/bash
# Общее для всех машин: учётные записи, вход, службы, которые в контейнере не нужны, и нетронутая копия для сброса урока.
set -e

# Номер 1000 в образе Node занят учётной записью node. Здесь она ни к чему: отдаём номер дежурному.
usermod -l duty -d /home/duty -m -c '' node
groupmod -n duty node
# Группы adm и systemd-journal читают журналы без sudo, как у первой учётной записи обычного сервера.
usermod -aG adm,systemd-journal duty
touch /home/duty/.hushlogin
echo 'duty ALL=(ALL) NOPASSWD:ALL' >/etc/sudoers.d/duty
useradd --system -u 900 -M -s /usr/sbin/nologin uborka
useradd --system -u 901 -M -s /usr/sbin/nologin kody
useradd --system -u 902 -M -s /usr/sbin/nologin stat
echo 'LANG=C.UTF-8' >/etc/default/locale

# Журнал системы — на диске, чтобы он пережил перезагрузку.
mkdir -p /etc/systemd/journald.conf.d /var/log/journal
printf '[Journal]\nStorage=persistent\nSystemMaxUse=32M\nRateLimitBurst=0\n' >/etc/systemd/journald.conf.d/lab.conf

# В контейнере нет ни консоли, ни своих дисков, а обновления здесь ни к чему.
systemctl mask -q getty.target console-getty.service dev-hugepages.mount sys-fs-fuse-connections.mount \
  systemd-remount-fs.service systemd-firstboot.service systemd-udevd.service \
  user@.service apt-daily.timer apt-daily-upgrade.timer dpkg-db-backup.timer e2scrub_all.timer fstrim.timer || true
systemctl disable -q nginx nsd unbound || true
systemctl enable -q ssh.service
unlink /etc/nginx/sites-enabled/default

# Пускаем только по ключу. Ключи лаборатория создаёт при первом запуске, в общем томе.
printf 'PasswordAuthentication no\nAuthorizedKeysFile /keys/%%u.pub\nPrintLastLog no\nPrintMotd no\n' >/etc/ssh/sshd_config.d/lab.conf
# Машины лаборатории живут внутри Docker, поэтому отпечаток здесь не сверяем. На работе его сверяют.
cat >/etc/ssh/ssh_config.d/lab.conf <<'EOF'
Host laptop names door app new
  User duty
  IdentityFile /keys/duty
  StrictHostKeyChecking no
  UserKnownHostsFile /dev/null
  LogLevel ERROR
  ConnectTimeout 5
EOF

# Второй вход, для команды lab: он лежит вне /etc и работает, даже если ученик сломал обычный.
ssh-keygen -q -t ed25519 -N '' -C '' -f /usr/lib/lab-image/host_key
install -m 644 /usr/lib/lab-image/control.service /usr/lib/systemd/system/lab-control.service
ln -s ../lab-control.service /usr/lib/systemd/system/multi-user.target.wants/lab-control.service

printf '#!/bin/sh\nexec node /usr/lib/lab/cli/main.mjs "$@"\n' >/usr/bin/lab
chmod 755 /usr/bin/lab

# Нетронутая копия: из неё lab start возвращает машину к началу урока.
mkdir -p /usr/lib/pristine/var/log /usr/lib/pristine/var/lib
cp -a /etc /home /srv /opt /root /usr/lib/pristine/
cp -a /var/log/nginx /usr/lib/pristine/var/log/
cp -a /var/lib/logrotate /var/lib/nginx /usr/lib/pristine/var/lib/
