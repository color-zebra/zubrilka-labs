# Ноутбук дежурного и склад образов, с которого кластер берёт программы.
ARG NODE=node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33

FROM gcr.io/go-containerregistry/crane@sha256:a7c3de7971100561a150ba68fd3f4beff59555320f7273acaedcfa58fa59a5c7 AS crane

FROM $NODE AS store
ARG TARGETARCH
COPY --from=crane /ko-app/crane /usr/local/bin/crane
COPY image/versions.txt image/pack.sh /pack/
# Служебные образы не зависят от программ: правка программы не скачивает их заново.
RUN sh /pack/pack.sh system
COPY programs /pack/app
RUN sh /pack/pack.sh programs

FROM $NODE
ARG TARGETARCH
RUN apk add --no-cache bash nano less curl
ADD --chmod=755 https://dl.k8s.io/release/v1.37.4/bin/linux/${TARGETARCH}/kubectl /usr/local/bin/kubectl
COPY --from=alpine/helm:4.3.3@sha256:7a67b35df96f2ebc295072d4748a82853224c8ea70eed5aaddc107482d0589ba /usr/bin/helm /usr/local/bin/helm
RUN printf '#!/bin/sh\nexec node /usr/lib/lab/cli/main.mjs "$@"\n' >/usr/local/bin/lab && chmod +x /usr/local/bin/lab
COPY --from=store /store /store
ENV LANG=C.UTF-8
