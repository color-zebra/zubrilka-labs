# Тот же Node и те же пакеты, что у практикума, и приборы дежурного: top, ps, ss, iostat.
FROM node:26.15.1-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e
RUN apt-get update && apt-get install -y --no-install-recommends procps iproute2 sysstat && rm -rf /var/lib/apt/lists/*
COPY image/package.json image/package-lock.json /
RUN cd / && npm ci --no-audit --no-fund
RUN mkdir -p /dist /photos /workspace/server/src && echo '{ "type": "module" }' > /dist/package.json
CMD ["node"]
