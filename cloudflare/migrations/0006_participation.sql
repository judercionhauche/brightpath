-- Group participation per class: each participation is worth 5 points.
CREATE TABLE participation (
    group_id INTEGER NOT NULL REFERENCES class_groups(id) ON DELETE CASCADE,
    lesson TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
    PRIMARY KEY (group_id, lesson)
);
