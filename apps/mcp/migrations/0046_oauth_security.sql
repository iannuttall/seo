-- Token revocation version on users so connected MCP agents can be signed out
-- without deleting the account, plus single-use tracking for OAuth auth codes.

ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS oauth_used_codes (
  jti TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS oauth_used_codes_expires ON oauth_used_codes(expires_at);
