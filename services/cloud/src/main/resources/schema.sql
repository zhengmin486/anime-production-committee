-- PostgreSQL 兼容 schema；H2 测试使用 MODE=PostgreSQL。
CREATE TABLE IF NOT EXISTS cloud_saves (
    id VARCHAR(36) PRIMARY KEY,
    player_id VARCHAR(128) NOT NULL,
    slot VARCHAR(64) NOT NULL,
    version BIGINT NOT NULL,
    payload TEXT NOT NULL,
    payload_sha256 VARCHAR(64) NOT NULL,
    payload_bytes BIGINT NOT NULL,
    device_id VARCHAR(128),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT uq_cloud_saves_player_slot UNIQUE (player_id, slot)
);

CREATE INDEX IF NOT EXISTS idx_cloud_saves_player ON cloud_saves (player_id);

CREATE TABLE IF NOT EXISTS template_seasons (
    season_id VARCHAR(64) PRIMARY KEY,
    active_version BIGINT NOT NULL,
    active_etag VARCHAR(128) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE TABLE IF NOT EXISTS template_versions (
    season_id VARCHAR(64) NOT NULL,
    version BIGINT NOT NULL,
    etag VARCHAR(128) NOT NULL,
    status VARCHAR(16) NOT NULL,
    template_count INT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (season_id, version)
);

CREATE TABLE IF NOT EXISTS season_templates (
    season_id VARCHAR(64) NOT NULL,
    version BIGINT NOT NULL,
    template_id VARCHAR(128) NOT NULL,
    template_type VARCHAR(32) NOT NULL,
    etag VARCHAR(128) NOT NULL,
    status VARCHAR(16) NOT NULL,
    payload TEXT NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (season_id, version, template_id)
);

CREATE INDEX IF NOT EXISTS idx_season_templates_season_status
    ON season_templates (season_id, status);
