# на app
sudo tee /etc/logrotate.d/uborka >/dev/null <<'END'
/var/uborka/log/uborka.log {
  daily
  rotate 3
  missingok
  create 640 uborka uborka
  postrotate
    systemctl reload uborka
  endscript
}
END
