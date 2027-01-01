# Ноутбук дежурного и склад образов. Склад собирает тот же pack.sh, что и в infra/cluster, только программы другие.
ARG NODE=node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
FROM gcr.io/go-containerregistry/crane@sha256:a7c3de7971100561a150ba68fd3f4beff59555320f7273acaedcfa58fa59a5c7 AS crane

FROM $NODE AS store
ARG TARGETARCH
COPY --from=crane /ko-app/crane /usr/local/bin/crane
COPY --from=cluster image/pack.sh image/versions.txt /pack/
RUN sh /pack/pack.sh system
RUN apk add --no-cache openssl && mkdir -p /pack/app && cd /pack/app && npm init -y >/dev/null \
  && npm install --no-audit --no-fund --save-exact pg@8.16.3 \
  && openssl req -x509 -newkey rsa:2048 -nodes -days 36500 -subj /CN=scaler -keyout scaler.key -out scaler.crt 2>/dev/null && chmod 644 scaler.key
COPY image/versions.txt /pack/
COPY programs /pack/app
RUN sh /pack/pack.sh programs

FROM $NODE
ARG TARGETARCH
RUN apk add --no-cache bash curl postgresql18-client || apk add --no-cache bash curl postgresql-client
ADD --chmod=755 https://dl.k8s.io/release/v1.37.4/bin/linux/${TARGETARCH}/kubectl /usr/local/bin/kubectl
COPY --from=store /pack/app /app
COPY --from=store /store /store
CMD ["node", "/usr/lib/registry.mjs"]
