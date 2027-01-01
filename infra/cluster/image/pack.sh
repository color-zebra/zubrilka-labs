#!/bin/sh
# Собирает склад /store: образы одной папкой, одинаковые слои лежат один раз. Docker внутри сборки не нужен.
set -e
platform=linux/$TARGETARCH
node=docker.io/library/node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33

case $1 in
system)
  for image in rancher/mirrored-pause:3.10.2 rancher/mirrored-coredns-coredns:1.15.0 \
    rancher/mirrored-metrics-server:v0.9.1 rancher/mirrored-library-traefik:3.8.1; do
    crane pull --platform "$platform" --format=oci --annotate-ref "docker.io/$image" /store
  done
  ;;
programs)
  # Временный склад внутри сборки: к общей основе дописываем слой с программами и номер версии.
  crane registry serve --address localhost:5001 >/dev/null 2>&1 &
  sleep 1
  tar -C /pack -cf /tmp/app.tar app
  crane append --platform "$platform" -b "$node" -f /tmp/app.tar -t localhost:5001/common:1
  while read -r name version; do
    [ -n "$name" ] || continue
    image=localhost:5001/$name:$version
    crane mutate localhost:5001/common:1 -t "$image" --workdir / --entrypoint node --cmd "/app/$name.mjs" --env "VERSION=$version"
    crane pull --format=oci --annotate-ref "$image" /store
  done </pack/versions.txt
  ;;
esac
