SELECT name, COALESCE(phone, email) AS contact
FROM guests;
