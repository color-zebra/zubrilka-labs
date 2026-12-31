# Кем быть этой машине. Сначала адреса и дороги, потом программа.
set -e
ROAD=${ROAD:-10.91.7}; ROAD6=${ROAD6:-7}
quiet() { env -u LD_PRELOAD "$@"; }
own() { quiet ip addr add "$1" dev lo; }
road() { quiet ip route replace "$1" via "$2"; }
all_roads() {
  [ "$1" = names ] || { road 192.0.2.53/32 $ROAD.53; }
  [ "$1" = resolvers ] || { road 192.0.2.128/28 $ROAD.54; }
  [ "$1" = old ] || road 192.0.2.10/32 $ROAD.10
  [ "$1" = files ] || road 203.0.113.20/32 $ROAD.20
  [ "$1" = site ] || road 198.51.100.2/32 $ROAD.30
  # Все остальные адреса — у гостей.
  [ "$1" = guests ] || { road 192.0.2.0/25 $ROAD.100; road 198.51.100.0/24 $ROAD.100; }
  # Длинные адреса есть у двух новых машин, у части гостей и у телефона. В офисе их нет.
  case "$1" in files | site | guests | phone)
    [ "$1" = files ] || road 2001:db8:20::20/128 fd91:$ROAD6::20
    [ "$1" = site ] || road 2001:db8:2::2/128 fd91:$ROAD6::30
    [ "$1" = phone ] || road 2001:db8:5000:ffff::/64 fd91:$ROAD6::102
    [ "$1" = guests ] || road 2001:db8:4000::/34 fd91:$ROAD6::100 ;;
  esac
}
all_roads "$1"
# Дороги наружу нет: иначе неизвестный адрес ушёл бы через шлюз Docker в настоящий интернет.
quiet ip route del default 2>/dev/null || true
quiet ip -6 route del default 2>/dev/null || true
case "$1" in
  names)
    own 192.0.2.53/32
    mkdir -p /zone && cp /stand/names/* /zone/
    exec nsd -d -c /stand/nsd.conf ;;
  resolvers)
    # Офис, два домашних провайдера и два мобильных оператора: у каждого своя память.
    for n in 129 130 131 132 133; do
      own 192.0.2.$n/32
      sed "s/@IP@/192.0.2.$n/" /stand/unbound.conf > /tmp/$n.conf
      unbound -d -p -c /tmp/$n.conf &
    done
    wait ;;
  old | files | site)
    case "$1" in
      old) own 192.0.2.10/32 ;;
      files) own 203.0.113.20/32; own 2001:db8:20::20/128 ;;
      site) own 198.51.100.2/32; own 2001:db8:2::2/128 ;;
    esac
    [ "$1" = files ] && quiet node /stand/photos.mjs
    mkdir -p /etc/nginx/kluch && cp /stand/nginx-"$1"/*.conf /etc/nginx/kluch/
    exec nginx -c /stand/nginx.conf ;;
  guests)
    quiet ip route add local 192.0.2.0/25 dev lo
    quiet ip route add local 198.51.100.0/24 dev lo
    quiet ip -6 route add local 2001:db8:4000::/34 dev lo
    exec sleep infinity ;;
  office)
    echo 'nameserver 192.0.2.129' > /etc/resolv.conf
    exec sleep infinity ;;
  phone)
    own 2001:db8:5000:ffff::7/128
    quiet ip route replace 2001:db8:20::20/128 via fd91:$ROAD6::20 src 2001:db8:5000:ffff::7
    echo 'nameserver 192.0.2.132' > /etc/resolv.conf
    exec sleep infinity ;;
esac
