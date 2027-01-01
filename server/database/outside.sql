-- База пятого практикума: учебный «Ключ» 16 мая 2033 года. Все люди, почты и цены выдуманы. Деньги — целые копейки.
CREATE EXTENSION btree_gist;

CREATE TABLE guests (
  id integer PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  -- Согласился ли получать рассылку (с урока 5-6).
  news boolean NOT NULL DEFAULT false
);
INSERT INTO guests (id, name, email, news)
SELECT n,
  (ARRAY['Дарья Ёлкина','Семён Ушаков','Рената Гильманова','Олег Пак','Вера Соболь','Тимур Асадов','Нина Щукина','Лев Горохов','Эльза Кох','Борис Чайка'])[(n - 1) % 10 + 1],
  'guest' || n || '@example.com',
  n <= 30
FROM generate_series(1, 60) AS n;

CREATE TABLE flats (
  id integer PRIMARY KEY,
  title text NOT NULL,
  -- За ночь.
  price bigint NOT NULL CHECK (price > 0)
);
INSERT INTO flats
SELECT n,
  (ARRAY['Студия у моря','Квартира на Баумана','Дом с верандой','Мансарда у парка','Лофт на набережной'])[(n - 1) % 5 + 1] || ', № ' || n,
  (ARRAY[420000, 310000, 540000, 260000, 380000])[(n - 1) % 5 + 1]
FROM generate_series(1, 60) AS n;

CREATE TABLE bookings (
  id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  flat_id integer NOT NULL REFERENCES flats (id),
  guest_id integer NOT NULL REFERENCES guests (id),
  -- Первая ночь и сколько их.
  day date NOT NULL,
  nights integer NOT NULL CHECK (nights BETWEEN 1 AND 30),
  -- За всю поездку.
  total bigint NOT NULL CHECK (total > 0),
  -- waiting — ждём оплату, confirmed — подтверждена, cancelled — снята.
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'confirmed', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Две живые брони одной квартиры на одну ночь база не примет.
  CONSTRAINT one_guest_a_night EXCLUDE USING gist (flat_id WITH =, daterange(day, day + nights) WITH &&) WHERE (status <> 'cancelled')
);

CREATE SEQUENCE payment_numbers START 58117;
CREATE TABLE payments (
  -- Наш номер: p-58117.
  id text PRIMARY KEY,
  booking_id integer NOT NULL REFERENCES bookings (id),
  amount bigint NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'succeeded', 'failed')),
  -- Номер платежа у платёжного сервиса и адрес его страницы. Пусто — сервис нам ещё не ответил.
  service_id text,
  page text,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  -- Сколько из этого уже возвращено или обещано (с урока 5-4). Больше, чем заплачено, база не запишет.
  refunded bigint NOT NULL DEFAULT 0 CHECK (refunded BETWEEN 0 AND amount)
);
CREATE INDEX ON payments (booking_id);

-- Дела поддержки: с ними программа сама не разберётся. На один платёж и одну причину — одно дело.
CREATE TABLE cases (
  payment_id text NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (payment_id, reason)
);

-- Сообщения платёжного сервиса, как пришли (с урока 5-2). n — порядок, в котором их записали.
CREATE TABLE payment_events (
  id text PRIMARY KEY,
  body jsonb NOT NULL,
  done boolean NOT NULL DEFAULT false,
  n bigint GENERATED ALWAYS AS IDENTITY,
  received_at timestamptz NOT NULL DEFAULT now()
);

-- Отложенные дела: их делает исполнитель (с урока 5-2).
CREATE TABLE jobs (
  id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  kind text NOT NULL,
  payload jsonb NOT NULL,
  -- waiting — ждёт, done — сделано, review — нужен человек.
  state text NOT NULL DEFAULT 'waiting',
  tries integer NOT NULL DEFAULT 0,
  last_error text,
  take_no integer NOT NULL DEFAULT 0,
  taken_until timestamptz,
  not_before timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Отчёт платёжного сервиса за один день (с урока 5-3): только прошедшие платежи. order_id — наш номер.
CREATE TABLE report (
  order_id text PRIMARY KEY,
  amount bigint NOT NULL
);

-- Что и когда сверили. Нет записи за день — его никто не проверял.
CREATE TABLE checks (
  id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  -- По часам платёжного сервиса, по Москве.
  day date NOT NULL,
  payments integer NOT NULL,
  differences integer NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now()
);

-- Акции (с урока 5-4): столько ночей в этой квартире — за такую цену.
CREATE TABLE offers (
  flat_id integer NOT NULL REFERENCES flats (id),
  nights integer NOT NULL,
  total bigint NOT NULL,
  PRIMARY KEY (flat_id, nights)
);
INSERT INTO offers VALUES (20, 3, 1000000), (21, 7, 100), (22, 3, 900000);

-- Сколько стоит каждая ночь брони, копейки. Записывают один раз, при бронировании.
CREATE TABLE nights (
  booking_id integer NOT NULL REFERENCES bookings (id),
  day date NOT NULL,
  price bigint NOT NULL,
  PRIMARY KEY (booking_id, day)
);

-- Возвраты. way: service — через платёжный сервис, bank — переводом со счёта. status: asked — записан, done — деньги ушли, failed — не вышел.
CREATE SEQUENCE refund_numbers START 301;
CREATE TABLE refunds (
  id text PRIMARY KEY,
  payment_id text NOT NULL REFERENCES payments (id),
  amount bigint NOT NULL CHECK (amount > 0),
  way text NOT NULL CHECK (way IN ('service', 'bank')),
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'asked' CHECK (status IN ('asked', 'done', 'failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  done_at timestamptz
);

-- Фотографии квартир (с урока 5-5): строка здесь, а сам файл — в хранилище под именем key.
CREATE TABLE photos (
  id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  flat_id integer NOT NULL REFERENCES flats (id),
  key text NOT NULL,
  place integer NOT NULL,
  -- waiting — ждём файл, checking — проверяем, shown — показано, gone — удалено, но файл ещё лежит.
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'checking', 'shown', 'gone')),
  -- Какое фото это заменит.
  replaces integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Снимки «Осмотра»: жилец снимает квартиру в день заезда. Файлы — в том же хранилище.
CREATE TABLE inspection_photos (
  booking_id integer NOT NULL,
  key text PRIMARY KEY
);

-- Письма, которые мы должны людям (с урока 5-6). waiting — ждёт отправки, sent — ушло, refused — не уйдёт.
CREATE TABLE letters (
  id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  kind text NOT NULL CHECK (kind IN ('booked', 'news')),
  -- О чём: номер брони или рассылки.
  about text NOT NULL,
  email text NOT NULL,
  subject text NOT NULL,
  text text NOT NULL,
  token text,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'sent', 'refused')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, about, email)
);
CREATE SEQUENCE news_numbers START 1;

-- Чья ссылка «Больше не присылать».
CREATE TABLE mail_tokens (
  token text PRIMARY KEY,
  email text NOT NULL
);

-- Кому больше не писать. kind: news — рассылки, all — ничего.
CREATE TABLE do_not_mail (
  email text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('news', 'all')),
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (email, kind)
);
