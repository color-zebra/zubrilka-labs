#!/bin/bash
# Поднимается ли настоящий systemd в контейнере без privileged. Ответ нужен один раз, чтобы не гадать.
out=$1; mkdir -p "$out"
docker version --format 'docker {{.Server.Version}}' >"$out/10-docker"
docker info --format 'cgroup v{{.CgroupVersion}} {{.CgroupDriver}} {{.Architecture}}' >>"$out/10-docker"
printf 'FROM node:26-slim\nRUN apt-get update && apt-get install -y --no-install-recommends systemd systemd-sysv dbus && rm -rf /var/lib/apt/lists/*\nCMD ["/sbin/init"]\n' |
  docker build -q -t sd - >/dev/null
try() {
  name=$1; shift
  { echo "== $name: $*"
    docker run -d --name "$name" --tmpfs /run --tmpfs /run/lock --tmpfs /tmp --stop-signal SIGRTMIN+3 -e container=docker "$@" sd 2>&1 | tail -1 | cut -c1-200
    sleep 8
    docker inspect "$name" --format 'состояние: {{.State.Status}}, код {{.State.ExitCode}}' 2>&1
    docker logs "$name" 2>&1 | tail -8
    docker exec "$name" systemctl is-system-running 2>&1
    docker exec "$name" systemctl --failed --no-pager --no-legend 2>&1 | head -5
    docker exec "$name" bash -c 'printf "[Unit]\nDescription=Проба\n[Service]\nExecStart=/usr/local/bin/node -e \"setInterval(()=>{},1e3)\"\n[Install]\nWantedBy=multi-user.target\n" >/etc/systemd/system/p.service; systemctl daemon-reload; systemctl enable --now p; systemctl status p --no-pager' 2>&1 | head -20
    docker rm -f "$name" >/dev/null 2>&1; } >"$out/$name"
}
try 11-plain
try 12-cgroup-rw -v /sys/fs/cgroup:/sys/fs/cgroup:rw --cgroupns=host
try 13-writable --security-opt writable-cgroups=true
try 14-sysadmin --cap-add SYS_ADMIN --security-opt apparmor=unconfined
exit 0
