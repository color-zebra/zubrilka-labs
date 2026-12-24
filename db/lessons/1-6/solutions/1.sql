UPDATE agency_sheet
SET owner_phone = '+7 900 000-03-01'
WHERE owner_name = 'Павел Рудин';

INSERT INTO cities (name, timezone)
SELECT DISTINCT city, timezone
FROM agency_sheet
ON CONFLICT (name) DO NOTHING;

INSERT INTO owners (name, phone, joined_on)
SELECT DISTINCT owner_name, owner_phone,
       '2026-09-10'::date
FROM agency_sheet;

INSERT INTO guests (name, email)
SELECT DISTINCT guest_name, guest_email
FROM agency_sheet
ON CONFLICT (email) DO NOTHING;
