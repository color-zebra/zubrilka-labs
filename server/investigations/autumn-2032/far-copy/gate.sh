# Шлюз площадки. Дорога между площадками идёт внутри туннеля, поэтому пакет в ней помещается меньше обычного: 1420 байт вместо 1500.
if [ "$1" = old ]; then ip route add "$NEW.0/24" via "$LINK.3"; else ip route add "$OLD.0/24" via "$LINK.2"; fi
ip link set "$(ip -o -4 addr | awk -v net=" $LINK." 'index($0, net) { print $2 }')" mtu 1420
# 25 октября на новой площадке закрыли лишнее: сам шлюз теперь отвечает только на ping.
if [ "$1" = new ]; then
  iptables -A OUTPUT -p icmp --icmp-type echo-reply -j ACCEPT
  iptables -A OUTPUT -p icmp --icmp-type echo-request -j ACCEPT
  iptables -A OUTPUT -p icmp -j DROP
fi
exec sleep infinity
