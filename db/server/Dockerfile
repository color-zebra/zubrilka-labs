FROM node:24-slim@sha256:c86ecead9e55a5210ac1727de38a4ca840bf03dcaf34dc9749addbf383b1920c
# Пакеты в корне: код лежит в подключённой папке, и Node находит пакеты, поднимаясь по дереву вверх.
COPY package.json package-lock.json /
RUN cd / && npm ci --no-audit --no-fund
COPY tsconfig.json watch.mjs /app/
RUN mkdir /dist && echo '{ "type": "module" }' > /dist/package.json
CMD ["node", "/app/watch.mjs"]
