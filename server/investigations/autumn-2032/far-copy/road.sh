# Машина знает дорогу на соседнюю площадку: через шлюз своей. Потом запускает то, ради чего её включили.
if ip -o -4 addr | grep -q " $OLD\."; then ip route add "$NEW.0/24" via "$OLD.2"; else ip route add "$OLD.0/24" via "$NEW.2"; fi
exec "$@"
