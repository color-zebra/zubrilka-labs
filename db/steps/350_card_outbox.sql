-- Урок 3-5: исходящие события о правках квартир. Такую же таблицу для броней создаёт ученик.
CREATE TABLE card_outbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
