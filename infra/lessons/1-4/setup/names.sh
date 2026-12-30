install -m 755 $lab/machine/trevoga /usr/local/bin/trevoga
install -o stat -g stat -m 644 /dev/null /var/log/trevoga.log
systemctl enable -q storozh.timer
