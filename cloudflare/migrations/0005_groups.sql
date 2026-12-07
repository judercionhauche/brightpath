-- Class groups. Each student is in at most one group (group_id) and is either
-- active or has dropped out; dropped students keep their history but leave
-- the attendance roster, group counts and bulk emails.
CREATE TABLE class_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
ALTER TABLE registrations ADD COLUMN group_id INTEGER;
ALTER TABLE registrations ADD COLUMN status TEXT NOT NULL DEFAULT 'active';
