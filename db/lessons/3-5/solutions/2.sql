CREATE TABLE outbox (
  id bigint GENERATED ALWAYS AS IDENTITY
    PRIMARY KEY,
  kind text NOT NULL
    CHECK (kind IN ('booking', 'cancel')),
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
