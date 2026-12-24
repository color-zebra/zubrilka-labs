# Общий образ для всех лабораторий: клиенты Postgres (psql, pgbench), Node и npm-пакеты для проверок.
FROM node:24-slim@sha256:c86ecead9e55a5210ac1727de38a4ca840bf03dcaf34dc9749addbf383b1920c AS packages
WORKDIR /packages
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM postgres:18@sha256:979bccfde35445db618c65107d27d08c6c21339d8dc3ad4c830c6633947be0e4
COPY --from=packages /usr/local/bin/node /usr/local/bin/node
# Пакеты в корне: скрипты лежат в подключённых папках, и Node находит пакеты, поднимаясь по дереву вверх.
COPY --from=packages /packages/node_modules /node_modules
ENV LANG=C.UTF-8 PAGER= LESSCHARSET=utf-8
COPY psqlrc /etc/postgresql-common/psqlrc
ENV PSQLRC=/etc/postgresql-common/psqlrc
ENTRYPOINT []
CMD ["bash"]
