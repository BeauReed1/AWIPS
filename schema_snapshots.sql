-- Run once in phpMyAdmin. Holds only the latest picture and score for each student.
CREATE TABLE IF NOT EXISTS student_snapshots (
  student_id INT NOT NULL PRIMARY KEY,
  class_id   INT NOT NULL,
  img        MEDIUMTEXT NOT NULL,
  score      INT NULL,
  info       VARCHAR(120) NOT NULL DEFAULT '',
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX (class_id)
);
