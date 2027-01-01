# Один образ на терминал дежурного, базу, Jaeger и программы «Завтраков». Кто из них кто, решает compose.yaml.
FROM node:26.15.1-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS node
RUN mkdir /out && cp /usr/local/bin/node /usr/lib/*-linux-gnu/libatomic.so.1 /out/

FROM postgres:18@sha256:979bccfde35445db618c65107d27d08c6c21339d8dc3ad4c830c6633947be0e4
# Списки и архивы пакетов лежат в кэше сборки и в образ не попадают. Зеркало Debian иногда обрывает загрузку, поэтому попыток три.
RUN --mount=type=cache,target=/var/lib/apt/lists --mount=type=cache,target=/var/cache/apt \
  export DEBIAN_FRONTEND=noninteractive; \
  for try in 1 2 3; do \
    if apt-get -o APT::Update::Error-Mode=any update && apt-get -o Acquire::Retries=5 install -y --no-install-recommends nano curl; then exit 0; fi; \
    echo "Попытка $try не удалась, пробуем ещё раз"; sleep 5; \
  done; exit 1
COPY --from=node /out/node /usr/local/bin/node
COPY --from=node /out/libatomic.so.1 /usr/local/lib/
COPY --from=prom/prometheus:v3.17.0@sha256:a6f2ddb4d32d78318cb4b13444db5bc15121785be19b74599ae1067a9a20761c /bin/promtool /usr/local/bin/promtool
COPY --from=jaegertracing/jaeger:2.23.0@sha256:3823829974ccfc2485d2e48b165579091f32295022ae80ca49704e2f4834116e /cmd/jaeger/jaeger-linux /usr/local/bin/jaeger
RUN ldconfig && useradd -m -u 1000 -s /bin/bash duty && mkdir -p /data /copies /home/duty/breakfast
COPY image/bashrc /home/duty/.bashrc
COPY --chmod=755 image/as-duty image/lab image/base /usr/local/bin/
ENV LANG=C.UTF-8 HOME=/home/duty PAGER=cat PATH=/usr/lib/postgresql/18/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
ENTRYPOINT ["/usr/local/bin/as-duty"]
