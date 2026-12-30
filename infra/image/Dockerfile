# Один образ на все машины лаборатории. Кто из них кто, решает compose.yaml.
FROM node:26.15.1-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e
# Списки и архивы пакетов лежат в кэше сборки и в образ не попадают.
# Зеркало Debian иногда обрывает загрузку, поэтому попыток три.
RUN --mount=type=cache,target=/var/lib/apt/lists --mount=type=cache,target=/var/cache/apt \
  export DEBIAN_FRONTEND=noninteractive; \
  for try in 1 2 3; do \
    if apt-get -o APT::Update::Error-Mode=any update && apt-get -o Acquire::Retries=5 install -y --no-install-recommends \
      systemd systemd-sysv dbus libpam-systemd openssh-server openssh-client sudo \
      nginx nsd unbound bind9-dnsutils netcat-openbsd curl openssl ca-certificates \
      iproute2 procps psmisc lsof logrotate rsync nano less; then exit 0; fi; \
    echo "Попытка $try не удалась, пробуем ещё раз"; sleep 5; \
  done; exit 1
COPY setup.sh control.conf control.service /usr/lib/lab-image/
RUN bash /usr/lib/lab-image/setup.sh
ENV LANG=C.UTF-8
STOPSIGNAL SIGRTMIN+3
CMD ["/usr/lib/systemd/systemd"]
