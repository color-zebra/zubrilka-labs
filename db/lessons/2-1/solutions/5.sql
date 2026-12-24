CREATE UNIQUE INDEX guests_lower_email_idx
  ON guests (lower(email));
