# nginx на старой площадке. Три копии рядом с ним, четвёртая сегодня на новой площадке, а вчера была тут же.
[ "$1" = new ] && fourth="$NEW.14" || fourth="$OLD.14"
cat > /tmp/door.conf <<CONF
user root;
worker_processes 2;
daemon off;
pid /run/nginx.pid;
env LD_PRELOAD;
env FAKETIME;
env FAKETIME_DONT_FAKE_MONOTONIC;
env TZ;
error_log /var/log/nginx/error.log;
events { worker_connections 4096; }
http {
  log_format k '\$time_iso8601 "\$request" \$status \$body_bytes_sent copy=\$upstream_addr answered=\$upstream_status time=\$request_time';
  access_log /var/log/nginx/access.log k;
  upstream klyuch {
    zone klyuch 64k;
    server $OLD.11:3000;
    server $OLD.12:3000;
    server $OLD.13:3000;
    server $fourth:3000;
  }
  server {
    listen 80;
    proxy_connect_timeout 2s;
    proxy_read_timeout 10s;
    proxy_set_header Host \$host;
    location / { proxy_pass http://klyuch; }
  }
}
CONF
exec nginx -c /tmp/door.conf
