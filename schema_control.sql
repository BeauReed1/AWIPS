-- Run once in phpMyAdmin. Adds grade and score history to each student's latest snapshot.
ALTER TABLE student_snapshots ADD COLUMN grade CHAR(1) NULL, ADD COLUMN history TEXT NULL;
