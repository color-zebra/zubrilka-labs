# Машины стенда: Node с клиентом Postgres. libfaketime сдвигает часы целиком: журналы сами печатают март 2032 года.
FROM node:26.15.1-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS node
RUN for try in 1 2 3; do \
    if apt-get -o APT::Update::Error-Mode=any update && apt-get -o Acquire::Retries=5 install -y --no-install-recommends faketime tzdata curl; \
    then exit 0; fi; \
    echo "Попытка $try не удалась, пробуем ещё раз"; sleep 5; \
  done; exit 1
RUN rm -rf /var/lib/apt/lists/* && cp "$(dpkg -L libfaketime | grep 'libfaketime.so.1$')" /usr/lib/faketime.so \
  && ln -sf /usr/share/zoneinfo/Europe/Moscow /etc/localtime
RUN mkdir /pg && cd /pg && npm init -y >/dev/null && npm install --no-audit --no-fund --save-exact pg@8.16.3
CMD ["node"]

# База с теми же часами: время в таблицах ставит она сама.
FROM postgres:18@sha256:979bccfde35445db618c65107d27d08c6c21339d8dc3ad4c830c6633947be0e4 AS base
COPY --from=node /usr/lib/faketime.so /usr/lib/faketime.so

# Прокси с теми же часами, для стенда june-2033.
FROM node AS door
RUN apt-get -o APT::Update::Error-Mode=any update && apt-get -o Acquire::Retries=5 install -y --no-install-recommends nginx && rm -rf /var/lib/apt/lists/* && mkdir -p /var/cache/partners
CMD ["nginx"]
