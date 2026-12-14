-- Run once in phpMyAdmin. Stores the latest live state per student (replaced every update).
CREATE TABLE IF NOT EXISTS student_states (
  student_id INT NOT NULL PRIMARY KEY,
  class_id   INT NOT NULL,
  state      TEXT NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX (class_id)
);
