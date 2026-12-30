install -m 755 $lab/machine/gavan-cert /usr/local/bin/gavan-cert
chmod 755 /etc/gavan-cert/hooks/*
gavan-cert issue uborka.gavan.example >/dev/null
systemctl enable -q nginx gavan-cert.timer
