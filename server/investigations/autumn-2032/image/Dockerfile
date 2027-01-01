# Один образ на все машины стенда: Node, nginx, хозяин имён, посредник имён и приборы дежурного.
# libfaketime сдвигает часы целиком: журналы и команды сами печатают осень 2032 года.
FROM node:26.15.1-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e
RUN for try in 1 2 3; do \
    if apt-get -o APT::Update::Error-Mode=any update && apt-get -o Acquire::Retries=5 install -y --no-install-recommends \
      nginx nsd unbound bind9-dnsutils netcat-openbsd curl openssl ca-certificates iproute2 procps faketime tzdata; \
    then exit 0; fi; \
    echo "Попытка $try не удалась, пробуем ещё раз"; sleep 5; \
  done; exit 1
RUN rm -rf /var/lib/apt/lists/* /etc/nginx/sites-enabled/* && ln -sf "$(dpkg -L libfaketime | grep 'libfaketime.so.1$')" /usr/lib/faketime.so \
  && ln -sf /usr/share/zoneinfo/Europe/Moscow /etc/localtime && mkdir -p /var/log/nginx /data/foto
WORKDIR /
RUN mkdir /pg && cd /pg && npm init -y >/dev/null && npm install --no-audit --no-fund --save-exact pg@8.16.3
CMD ["node"]
