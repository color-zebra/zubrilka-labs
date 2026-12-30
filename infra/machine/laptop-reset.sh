#!/bin/bash
# Ноутбук к началу урока: верим только главному сертификату лаборатории, curl проверяет всё.
[ ! -f ~/.curlrc ] || unlink ~/.curlrc
extra=$(find /usr/local/share/ca-certificates -name '*.crt' ! -name gavan-root.crt)
[ -z "$extra" ] || { sudo find /usr/local/share/ca-certificates -name '*.crt' ! -name gavan-root.crt -delete; sudo update-ca-certificates --fresh; } >/dev/null 2>&1
sudo unbound-control -c /etc/unbound/unbound.conf reload >/dev/null
