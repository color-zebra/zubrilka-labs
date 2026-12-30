-- События раздела для компаний: план Веры заработал 6 марта 2030 года. Первую неделю создание брони писал ещё и браузер.
CREATE TABLE section_events (
  event_id UInt32,
  occurred_at DateTime,
  name LowCardinality(String),
  visitor_id UInt32,
  user_id UInt32,
  company_id UInt32,
  draft_id UInt32,
  booking_id UInt32,
  step LowCardinality(String),
  device LowCardinality(String),
  sent_by LowCardinality(String),
  version UInt8
)
ENGINE = MergeTree
ORDER BY (name, occurred_at);

INSERT INTO section_events
SELECT e.event_id, e.occurred_at, e.name, e.visitor_id, e.user_id, e.company_id, e.draft_id, b.id, e.step, e.device, e.sent_by, e.version
FROM raw_section_events AS e
LEFT JOIN (SELECT ref, id FROM raw_numbered WHERE kind = 'компания' AND ref > 0) AS b ON b.ref = e.ref;
