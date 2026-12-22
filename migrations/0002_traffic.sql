-- Daily counters keyed only by public resource and source labels.
CREATE TABLE traffic_daily (
    day INTEGER NOT NULL,
    resource TEXT NOT NULL,
    source TEXT NOT NULL,
    count INTEGER NOT NULL,
    PRIMARY KEY (day, resource, source)
) WITHOUT ROWID;
