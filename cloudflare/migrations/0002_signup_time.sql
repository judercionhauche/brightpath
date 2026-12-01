-- When each signup arrived (ISO 8601, UTC). Older rows stay NULL.
ALTER TABLE registrations ADD COLUMN created_at TEXT;
