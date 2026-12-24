// Проба Артёма: каждая квартира — один документ. Внутри удобства, имя хозяина и три последних отзыва.
const APARTMENTS = `
  SELECT a.id, a.title, c.name AS city, a.rooms, a.price_per_night AS price, a.pets_allowed AS pets,
         o.id AS host_id, o.name AS host_name, a.rating_avg, a.reviews_count,
         (SELECT json_agg(m.name ORDER BY m.id)
          FROM apartment_amenities AS am JOIN amenities AS m ON m.id = am.amenity_id
          WHERE am.apartment_id = a.id) AS amenities,
         r.reviews
  FROM apartments AS a
  JOIN cities AS c ON c.id = a.city_id
  JOIN owners AS o ON o.id = a.owner_id
  LEFT JOIN (
    SELECT apartment_id, json_agg(json_build_object('booking', booking_id, 'rating', rating, 'text', body) ORDER BY place DESC) AS reviews
    FROM (
      SELECT b.apartment_id, r.booking_id, r.rating, r.body,
             row_number() OVER (PARTITION BY b.apartment_id ORDER BY r.created_at DESC, r.id DESC) AS place
      FROM reviews AS r JOIN bookings AS b ON b.id = r.booking_id
    ) AS s
    WHERE place <= 3
    GROUP BY apartment_id
  ) AS r ON r.apartment_id = a.id
  WHERE a.published_on IS NOT NULL
  ORDER BY a.id`;

/** Чего не знаем, того в документе просто нет: пустых полей не пишем. */
function toDocument(row) {
  const document = {
    _id: Number(row.id),
    title: row.title,
    city: row.city,
    rooms: Number(row.rooms),
    price: Number(row.price),
    host: { id: Number(row.host_id), name: row.host_name },
    amenities: JSON.parse(row.amenities ?? "[]"),
    rating: { avg: Number(row.rating_avg ?? 0), count: Number(row.reviews_count) },
    reviews: JSON.parse(row.reviews ?? "[]").map((review) => (review.text === null ? { booking: review.booking, rating: review.rating } : review)),
  };
  if (row.pets !== null) document.pets = row.pets === "t";
  return document;
}

export default async function apply({ postgres, mongo }) {
  const { rows } = await postgres.query(APARTMENTS);
  await mongo.collection("apartments").insertMany(rows.map(toDocument));
}
