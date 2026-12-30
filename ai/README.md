# Лаборатория «ИИ в продакшене»

Сервер сервиса «Ключ» с настоящей языковой моделью, которая работает у вас на компьютере. К ней написан курс «Практикум: ИИ в продакшене» в
[Зубрилке](https://zubrilka.vercel.app). Ключи API не нужны, наружу ничего не отправляется.

## Что понадобится

- Docker с Compose.
- **Около 3 ГБ на диске:** 2,2 ГБ — модели, остальное — два образа.
- **Около 6 ГБ памяти для Docker.** На Windows и Mac проверьте это до установки: Docker Desktop по умолчанию берёт половину памяти компьютера, при 8 ГБ это всего 4.
  На Mac предел меняют в Settings → Resources. На Windows — в файле `.wslconfig` в вашей домашней папке: раздел `[wsl2]`, строка `memory=6GB`, затем `wsl --shutdown`.
- Видеокарта не нужна. На процессоре модель отвечает от нескольких секунд до минуты.

## Начать

```
git clone https://github.com/color-zebra/zubrilka-labs.git
cd zubrilka-labs/ai
docker compose up -d
docker compose run --rm lab models
docker compose run --rm lab start 1-1
```

`lab models` скачивает модели, это нужно один раз. Прервалось — запустите снова, скачивание продолжится.

## Как проходить урок

Номер `1-2` — второй урок. Все команды — из папки `ai`:

| Команда | Что делает |
|---|---|
| `docker compose run --rm lab start 1-2` | кладёт код урока в `workspace/server`; прежний код, если вы его меняли, копирует рядом |
| `docker compose run --rm lab check 1-2` | проверяет все задания урока; `check 1-2 3` — только третье |
| `docker compose run --rm lab solution 1-2 3` | показывает решение |
| `docker compose run --rm lab ask "Когда вернут залог?"` | спрашивает помощника; `ask "…" Лида` — от имени жильца |
| `docker compose run --rm lab letter` | посылает помощнику длинное письмо |
| `docker compose run --rm lab parse 1` | разбирает объявление: 1, 2, 3 или свой текст |
| `docker compose run --rm lab find "Когда вернут залог?"` | показывает, что нашёл поиск |
| `docker compose run --rm lab search` | проверяет поиск на 36 вопросах; `search слова` — вместе с поиском по словам |
| `docker compose run --rm lab judge`, `lab release` | отчёт о судье и сравнение двух версий помощника |
| `docker compose run --rm lab assistant "Найди двушку" Лида` | чужой ассистент, который ходит к вашему серверу по MCP |
| `docker compose run --rm lab visits Лида` | просмотры и предложения жильца; `visits Лида 1` — подтвердить первое |
| `docker compose run --rm lab night новая` | ночная смена агента; без слова «новая» — продолжить прерванную |
| `docker compose run --rm lab bill` | сколько работала модель и как часто звали человека |

Чтобы не печатать начало команды каждый раз, заведите короткое имя. Оно живёт, пока открыто окно терминала:

- PowerShell — `function lab { docker compose run --rm lab @args }`;
- bash, zsh, Git Bash — `lab() { docker compose run --rm lab "$@"; }`.

Код сервера лежит в `workspace/server/src`, правила «Ключа» — в `workspace/server/rules`. Сохранили файл — через пару секунд сервер работает с новым.
Ошибки видны в журнале: `docker compose logs -f server`.

**Проверка модель не ждёт.** Она запускает копию вашего кода рядом с поддельной Ollama, которая отвечает по сценарию: верно, с выдумкой, ошибкой или молчанием. Поэтому
проверка занимает секунды, а её итог не зависит от того, что сегодня придумала модель.

## Своя Ollama: видеокарта или Mac

Образ лаборатории считает на процессоре. Если Ollama уже стоит у вас в системе и видит видеокарту, пусть сервер ходит в неё. Создайте в папке `ai` файл `.env`:

```
MODEL_URL=http://host.docker.internal:11434
```

Затем `docker compose up -d server` и `docker compose run --rm lab models`. На Linux такая Ollama должна слушать не только `127.0.0.1`: `OLLAMA_HOST=0.0.0.0`.

## Закончить

- `docker compose stop` — остановить всё; продолжить — `docker compose up -d`;
- `docker compose down -v` — удалить и модели тоже. Файлы в `workspace` останутся.

## Если не запускается

- **`Cannot connect to the Docker daemon`.** Docker не запущен. На Windows и Mac откройте Docker Desktop и дождитесь загрузки.
- **Модель отвечает ошибкой 500 или контейнер `ollama` перезапускается.** Скорее всего, не хватает памяти, см. «Что понадобится».
- **Ответ идёт несколько минут.** Процессор занят другим, или у него меньше четырёх ядер. Впишите в `.env` строку `MODEL_THREADS=2` и выполните `docker compose up -d`.
- **Порт занят.** Сервер слушает 54610, Ollama — 54611. Поменяйте первое число в `ports` в `compose.yaml`.
- **Обновили репозиторий.** Выполните `docker compose build` и `docker compose up -d`.
- **Не скачался образ Ollama.** Соберите его сами, это одна команда: `docker compose build ollama`.

## Лицензии

Образ `ghcr.io/color-zebra/zubrilka-labs/ollama` — это Alpine Linux и пакет [Ollama](https://github.com/ollama/ollama) (MIT), внутри которого
[llama.cpp](https://github.com/ggml-org/llama.cpp) (MIT). Тексты лицензий лежат в образе, в `/licenses`. Модели вы скачиваете сами из реестра Ollama: Qwen3 — Apache 2.0,
EmbeddingGemma — [Gemma Terms of Use](https://ai.google.dev/gemma/terms).

## Для авторов

- `docker compose run --rm lab selftest` — эталоны и другие верные решения проходят свои проверки, код начала урока и неверные решения не проходят. Один урок —
  `selftest 1-2`, одно задание десять раз подряд — `selftest 1-2 3 10`. С `-e LAB_VERBOSE=1` видно, что говорит проверка. Модели не нужны, работу ученика не трогает.
- Ответы модели для урока 1-3 настоящие, записаны заранее: `evals/record.mjs` спрашивает модель, `evals/judge.mjs` — судью, `evals/labels.json` — разметка: номера
  плохих ответов. Из них собраны `versions/1-3/evals/*.json`.
- Код урока складывается из слоёв `versions`: 1-1 — сервер целиком, дальше — эталоны прошлых уроков и новые файлы.
- Поддельная Ollama — `cli/fake.mjs`. Она повторяет обрезку окна версии 0.17.7; поменяли версию — сверьте с настоящей: `docker compose run --rm lab real`.
- **В образе Ollama есть ссылка `libggml-base.so.0`,** которой нет в пакете Alpine. Без неё модель молча работает в четыре раза медленнее. CI проверяет журнал.
- **Образ публикует только CI,** на пуше в `main`. Меняете `ollama/Dockerfile` — поднимите тег в `compose.yaml`: выложенный тег не перезаписывается.
