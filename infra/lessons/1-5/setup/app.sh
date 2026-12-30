# «Уборка» работает двумя копиями одной службы: uborka@1 и uborka@2.
systemctl disable -q uborka
unlink /etc/systemd/system/uborka.service
unlink /etc/uborka/uborka.env
systemctl enable -q uborka@1 uborka@2
