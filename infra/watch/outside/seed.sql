-- База «Завтраков» в начале урока.
drop schema public cascade;
create schema public;
create table customers (id text primary key, name text not null, kitchen_open boolean not null default true);
create table dishes (id integer generated always as identity primary key, customer text not null references customers, name text not null, price integer);
create table orders (
  id bigint generated always as identity primary key, customer text not null references customers, room text not null,
  dish text not null, day date not null, made_at timestamptz not null default now()
);
create table jobs (
  id bigint generated always as identity primary key, order_id bigint not null references orders on delete cascade, traceparent text, done_at timestamptz
);
create index on jobs (id) where done_at is null;

insert into customers (id, name) values ('gavan', 'Гавань'), ('topol', 'Тополь'), ('mayak', 'Маяк');
insert into dishes (customer, name, price) values
  ('gavan', 'Сырники со сметаной', 2200), ('gavan', 'Омлет с зеленью', 1900), ('gavan', 'Овсяная каша', 1200), ('gavan', 'Стакан воды', 0),
  ('topol', 'Блины с творогом', 1800), ('topol', 'Глазунья', 1600), ('topol', 'Чай с лимоном', 600), ('topol', 'Стакан воды', 0),
  ('mayak', 'Каша с яблоком', 1100), ('mayak', 'Бутерброд с сыром', 900), ('mayak', 'Сырники с вареньем', 1900), ('mayak', 'Стакан воды', 0);
