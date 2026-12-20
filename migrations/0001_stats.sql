-- One row per page load. Update the cumulative visible time in place.
CREATE TABLE pageviews (
    vid TEXT PRIMARY KEY,
    sid TEXT NOT NULL,
    at INTEGER NOT NULL,
    page TEXT NOT NULL,
    seconds INTEGER NOT NULL,
    source TEXT NOT NULL,
    campaign TEXT NOT NULL,
    country TEXT NOT NULL,
    device TEXT NOT NULL,
    actions TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX views_time ON pageviews(at);
CREATE INDEX views_session ON pageviews(sid, at);

-- Only the digest of each signed-in browser's random session token is stored.
CREATE TABLE sessions (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL);
