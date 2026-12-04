-- Who has been sent which email, so "Send to everyone" never emails anyone twice
-- and can pick up where it stopped. A campaign is the email's subject template.
CREATE TABLE email_log (
  student INTEGER NOT NULL,
  campaign TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sent', 'failed')),
  detail TEXT,
  sent_at TEXT NOT NULL,
  PRIMARY KEY (student, campaign)
);

-- The email draft, shared by everyone on the staff.
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
