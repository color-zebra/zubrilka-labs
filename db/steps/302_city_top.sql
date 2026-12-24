-- Урок 3-1: Вера уже построила индекс под список лучших квартир города (урок «Кэш перед базой»).
CREATE INDEX apartments_city_top_idx ON apartments
  (city_id, rating_avg DESC NULLS LAST, reviews_count DESC, id)
WHERE published_on IS NOT NULL;
