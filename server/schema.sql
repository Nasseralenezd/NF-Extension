-- One row per Twitch user. data is JSON: { settings, favorites, kickFavorites, youtubeFavorites }.
CREATE TABLE IF NOT EXISTS users (
  user_id TEXT PRIMARY KEY,
  data TEXT,
  rev INTEGER NOT NULL DEFAULT 0
);

-- Logged-in browsers. Only a hash of each session key is kept.
CREATE TABLE IF NOT EXISTS sessions (
  key_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
