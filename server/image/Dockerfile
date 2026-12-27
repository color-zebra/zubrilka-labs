# Один образ на всё: сервер ученика, чужие сервисы и команда lab.
# Node 26, а не 24: в 24.22–24.24 ответ кусками-строками с русскими буквами зависает у медленного получателя (nodejs/node#66781).
FROM node:26.15.1-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e
# Пакеты в корне: код лежит в подключённых папках, и Node находит пакеты, поднимаясь по дереву вверх.
COPY package.json package-lock.json /
RUN cd / && npm ci --no-audit --no-fund
RUN mkdir /dist /photos && echo '{ "type": "module" }' > /dist/package.json
CMD ["node"]
