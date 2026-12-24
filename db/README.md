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

При первом запуске Docker скачает образы базы, а при первой команде `lab` соберёт образ с инструментами. Оба раза придётся
подождать несколько минут, дальше всё быстро. Дальше базу можно открыть:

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
| `docker compose run --rm lab load` | показывает сценарии нагрузки; `load гонка` — запускает один |

Чтобы не печатать начало команды каждый раз, заведите короткое имя. Оно живёт, пока открыто окно терминала:

- PowerShell — `function lab { docker compose run --rm lab @args }`;
- bash, zsh, Git Bash — `lab() { docker compose run --rm lab "$@"; }`.

Дальше хватит `lab start 1-3`.

Свои запросы пишите в файлы `workspace/<урок>/<задание>.sql`, а в заданиях о сервере правьте код в `workspace/server/src`. Ни `start`, ни `reset` готовые файлы не трогают.
`run` выполняет файл целиком или, если в нём ошибка, не выполняет совсем.
Уроки можно открывать в любом порядке: база каждого не зависит от того, как вы решили предыдущий.

## Второй практикум: большая база и сервер

Это курс «Практикум: разгоняем базу». Уроки `2-1` … `2-7` работают на большом наборе: почти два миллиона броней. Первая команда `start 2-1` создаёт его за
минуту-другую и занимает около гигабайта на диске, дальше любой урок открывается за несколько секунд.

Проходили первый практикум раньше? Обновите лабораторию, ваши файлы и база останутся:

```
git pull
docker compose build lab
docker compose up -d
```

С урока `2-3` нужен сервер «Ключа», написанный на NestJS:

```
docker compose run --rm lab start 2-3
docker compose --profile server up -d
```

Он отвечает на http://localhost:54300, а его код лежит в `workspace/server/src`. Сохранили файл — сервер через пару секунд
перезапустился. Ошибки видны в журнале: `docker compose logs -f server`. Команды `start` и `reset` возвращают коду вид начала урока,
а ваш вариант сначала копируют в `workspace/server-<дата и время>`.

## Третий практикум: другие базы рядом с Postgres

Это курс «Практикум: кэш, аналитика и поиск», уроки `3-1` … `3-5`. Рядом с Postgres появляются Redis, MongoDB и ClickHouse, но не все сразу:
каждому уроку поднимаете только его базы. Профиль называется так же, как урок:

```
git pull
docker compose build lab server
docker compose --profile 3-1 up -d --wait
docker compose run --rm lab start 3-1
```

Пересобрать надо оба образа: в `lab` и в `server` появились библиотеки для новых баз.

| Урок | Что ещё поднимется | Память |
|---|---|---|
| `3-1` | Redis и сервер «Ключа» | до 0,5 ГБ |
| `3-2` | MongoDB | до 0,8 ГБ |
| `3-3` | ClickHouse | до 1 ГБ |
| `3-4` | сервер «Ключа» | до 0,5 ГБ |
| `3-5` | Redis, ClickHouse и сервер «Ключа» | до 1,5 ГБ |

Самому Postgres нужен ещё примерно гигабайт. Закончили урок — остановите его базы: `docker compose --profile 3-3 stop clickhouse`. Данные в них
беречь не нужно: `start` каждый раз создаёт их заново.

Файлы заданий теперь разные: `1.redis` — команды Redis, `1.js` — команда MongoDB, `4.mjs` — программа на Node, `1.sql` — Postgres или
ClickHouse, что именно — сказано в уроке. Команды `run`, `check` и `solution` для всех одни.

Консоли этих баз уже лежат в их контейнерах:

- Redis — `docker compose exec redis redis-cli`;
- MongoDB — `docker compose exec mongo mongosh klyuch`;
- ClickHouse — `docker compose exec clickhouse clickhouse-client -u student --password student -d klyuch`.

## Закончить

- `docker compose --profile "*" stop` — остановить всё, данные Postgres останутся;
- `docker compose --profile "*" down -v` — удалить базу. Файлы в `workspace` останутся.

## Если не запускается

- **`Cannot connect to the Docker daemon`.** Docker не запущен. На Windows и Mac откройте Docker Desktop и дождитесь загрузки.
- **`the input device is not a TTY`.** Так отвечает консоль `lab psql` в некоторых окнах Git Bash. Откройте PowerShell.
- **Порт занят.** База слушает 54320, веб-интерфейс — 54380, сервер — 54300, Redis — 54379, MongoDB — 54317,
  ClickHouse — 54323. Поменяйте первое число в `ports` в `compose.yaml`.
- **«Уроку нужны ещё базы, а они не отвечают».** Поднимите базы урока командой из самого сообщения.
- **Обновили репозиторий.** Выполните `docker compose build lab server` и `docker compose up -d`.

## Для авторов

- `docker compose run --rm lab selftest` — все эталоны проходят свои проверки, неверный ответ не проходит. Один урок —
  `selftest 2-5`, одно задание — `selftest 2-5 3`. Весь прогон — около десяти минут. Работает на отдельной базе `klyuch_selftest`; база и файлы ученика остаются как были. Ей нужны свой сервер и
  все базы третьего практикума: `docker compose --profile selftest up -d --wait`.
- Точки и их состав — `checkpoints.tsv`. Шаг `*.admin.sql` выполняет администратор базы, шаг `*.broken.sql` обязан сорваться,
  шаги `*.clickhouse.sql` и `*.mongo.mjs` идут в другие базы. Какие базы нужны точке, говорит последний столбец.
- `node ../tools/compare-solutions.mjs <курс.yaml> 2` — решения в уроках практикума 2 совпадают с эталонами. То же для практикумов 1 и 3.
