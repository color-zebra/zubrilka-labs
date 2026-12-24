# Сохранили файл — код собрался заново, и сервер перезапустился. Файлы опрашиваем раз в полсекунды: уведомления
# об изменениях из подключённой папки Windows до контейнера не доходят.
if [ ! -f /workspace/server/src/main.ts ]; then
  echo "Кода сервера пока нет. Выполните: docker compose run --rm lab start 2-3"
  until [ -f /workspace/server/src/main.ts ]; do sleep 1; done
fi

node /node_modules/typescript/lib/tsc.js -p /app -w --preserveWatchOutput \
  --watchFile fixedPollingInterval --watchDirectory fixedPollingInterval &
until [ -f /dist/main.js ]; do sleep 0.2; done
exec node --watch --watch-preserve-output --enable-source-maps /dist/main.js
