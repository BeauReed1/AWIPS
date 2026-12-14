-- Run once in phpMyAdmin. Lets the screen viewer ask a student's desktop to send pictures faster.
ALTER TABLE students ADD COLUMN watch_until DATETIME NULL;
