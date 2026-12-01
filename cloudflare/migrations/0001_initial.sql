CREATE TABLE registrations (
    id INTEGER PRIMARY KEY,
    submission TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    whatsapp TEXT NOT NULL,
    email TEXT NOT NULL,
    location TEXT NOT NULL,
    occupation TEXT NOT NULL,
    level TEXT NOT NULL,
    business TEXT NOT NULL,
    goals TEXT NOT NULL
);
CREATE TABLE attendance (
    student INTEGER NOT NULL REFERENCES registrations(id),
    lesson TEXT NOT NULL,
    mark TEXT NOT NULL CHECK (mark IN ('P', 'F')),
    PRIMARY KEY (student, lesson)
);
