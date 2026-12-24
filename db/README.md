# Лаборатория «Базы данных»

Настоящий Postgres с данными сервиса «Ключ»: хозяева, квартиры, гости, брони, платежи. Сломать его не страшно: база
возвращается в начало урока за пару секунд.

## Начать

```
git clone https://github.com/color-zebra/zubrilka-labs.git
cd zubrilka-labs/db
docker compose up -d
docker compose run --rm lab start 1-1
```

При первом запуске Docker скачает образы, поэтому он займёт несколько минут. Дальше базу можно открыть:

- в браузере — http://localhost:54380, вход не нужен;
- в консоли — `docker compose run --rm lab psql`, выход — `\q`;
- из своей программы — `postgres://student:student@localhost:54320/klyuch`.

## Как проходить урок

Номер `1-3` — третий урок первого практикума. Все команды — из папки `db`:

| Команда | Что делает |
|---|---|
| `docker compose run --rm lab start 1-3` | готовит базу к уроку и кладёт заготовки в `workspace/1-3` |
| `docker compose run --rm lab run 1-3 2` | выполняет ваш файл ко второму заданию и показывает вывод |
| `docker compose run --rm lab check 1-3` | проверяет все задания урока; `check 1-3 2` — только второе |
| `docker compose run --rm lab solution 1-3 2` | показывает решение |
| `docker compose run --rm lab reset` | возвращает базу к началу текущего урока |

Свои запросы пишите в файлы `workspace/<урок>/<задание>.sql`. Ни `start`, ни `reset` готовые файлы не трогают.
Уроки можно открывать в любом порядке: база каждого не зависит от того, как вы решили предыдущий.

## Закончить

- `docker compose stop` — остановить, данные останутся;
- `docker compose down -v` — удалить базу. Файлы в `workspace` останутся.

## Если не запускается

- **Порт занят.** База слушает 54320, веб-интерфейс — 54380. Поменяйте первое число в `ports` в `compose.yaml`.
- **Обновили репозиторий.** Выполните `docker compose build lab` и `docker compose up -d`.
