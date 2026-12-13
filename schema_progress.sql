-- Run once in phpMyAdmin on your InfinityFree database.
-- One row per signed-in user (keyed by their Auth0 ID), holding their saved NWS desktop data.
CREATE TABLE IF NOT EXISTS user_progress (
  user_sub   VARCHAR(128) NOT NULL PRIMARY KEY,
  data       MEDIUMTEXT NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
