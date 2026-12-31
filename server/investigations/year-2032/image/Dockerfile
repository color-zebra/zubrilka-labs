# Тот же Node, что у практикума, и свои пакеты: этому стенду нужен клиент Redis.
FROM node:26.15.1-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e
COPY investigations/year-2032/image/package.json investigations/year-2032/image/package-lock.json /
RUN cd / && npm ci --no-audit --no-fund
RUN mkdir -p /dist /workspace/server/src && echo '{ "type": "module" }' > /dist/package.json
CMD ["node"]
