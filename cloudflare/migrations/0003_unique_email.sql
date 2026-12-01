-- One signup per email address, ignoring case and surrounding spaces.
CREATE UNIQUE INDEX registrations_email_unique ON registrations (lower(trim(email))) WHERE email <> '';
