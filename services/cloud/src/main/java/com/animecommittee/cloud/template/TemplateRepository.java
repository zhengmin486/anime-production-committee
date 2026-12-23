package com.animecommittee.cloud.template;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

@Repository
public class TemplateRepository {

    private final JdbcTemplate jdbcTemplate;

    public TemplateRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public Optional<SeasonState> findSeason(String seasonId) {
        List<SeasonState> rows = jdbcTemplate.query(
                "SELECT season_id, active_version, active_etag, updated_at FROM template_seasons WHERE season_id = ?",
                (rs, rowNum) -> new SeasonState(
                        rs.getString("season_id"),
                        rs.getLong("active_version"),
                        rs.getString("active_etag"),
                        fromDb(rs, "updated_at")),
                seasonId);
        return rows.stream().findFirst();
    }

    public boolean hasActiveVersion(String seasonId) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM template_seasons WHERE season_id = ?", Integer.class, seasonId);
        return count != null && count > 0;
    }

    public void lockSeason(String seasonId) {
        jdbcTemplate.queryForList(
                "SELECT season_id FROM template_seasons WHERE season_id = ? FOR UPDATE", String.class, seasonId);
    }

    public void upsertSeason(String seasonId, long activeVersion, String activeEtag, Instant updatedAt) {
        int rows = jdbcTemplate.update(
                "UPDATE template_seasons SET active_version = ?, active_etag = ?, updated_at = ? WHERE season_id = ?",
                activeVersion, activeEtag, toDb(updatedAt), seasonId);
        if (rows == 0) {
            jdbcTemplate.update(
                    "INSERT INTO template_seasons (season_id, active_version, active_etag, updated_at) VALUES (?, ?, ?, ?)",
                    seasonId, activeVersion, activeEtag, toDb(updatedAt));
        }
    }

    public long maxVersion(String seasonId) {
        Long max = jdbcTemplate.queryForObject(
                "SELECT COALESCE(MAX(version), 0) FROM template_versions WHERE season_id = ?", Long.class, seasonId);
        return max == null ? 0 : max;
    }

    public void insertVersion(VersionRow row) {
        jdbcTemplate.update("""
                        INSERT INTO template_versions
                            (season_id, version, etag, status, template_count, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        """,
                row.seasonId(), row.version(), row.etag(), row.status(), row.templateCount(),
                toDb(row.createdAt()), toDb(row.updatedAt()));
    }

    public void insertTemplate(TemplateRow row) {
        jdbcTemplate.update("""
                        INSERT INTO season_templates
                            (season_id, version, template_id, template_type, etag, status, payload, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                row.seasonId(), row.version(), row.templateId(), row.templateType(), row.etag(),
                row.status(), row.payload(), toDb(row.updatedAt()));
    }

    public void updateVersionStatus(String seasonId, long version, String status, Instant updatedAt) {
        jdbcTemplate.update(
                "UPDATE template_versions SET status = ?, updated_at = ? WHERE season_id = ? AND version = ?",
                status, toDb(updatedAt), seasonId, version);
    }

    public void updateTemplatesStatus(String seasonId, long version, String status, Instant updatedAt) {
        jdbcTemplate.update(
                "UPDATE season_templates SET status = ?, updated_at = ? WHERE season_id = ? AND version = ?",
                status, toDb(updatedAt), seasonId, version);
    }

    public Optional<VersionRow> findActiveVersion(String seasonId) {
        List<VersionRow> rows = jdbcTemplate.query("""
                        SELECT v.season_id, v.version, v.etag, v.status, v.template_count, v.created_at, v.updated_at
                        FROM template_versions v
                        JOIN template_seasons s
                          ON s.season_id = v.season_id AND s.active_version = v.version
                        WHERE v.season_id = ?
                        """,
                this::mapVersion, seasonId);
        return rows.stream().findFirst();
    }

    public Optional<VersionRow> findVersion(String seasonId, long version) {
        List<VersionRow> rows = jdbcTemplate.query("""
                        SELECT season_id, version, etag, status, template_count, created_at, updated_at
                        FROM template_versions
                        WHERE season_id = ? AND version = ?
                        """,
                this::mapVersion, seasonId, version);
        return rows.stream().findFirst();
    }

    public List<VersionRow> listVersions(String seasonId) {
        return jdbcTemplate.query("""
                        SELECT season_id, version, etag, status, template_count, created_at, updated_at
                        FROM template_versions
                        WHERE season_id = ?
                        ORDER BY version DESC
                        """,
                this::mapVersion, seasonId);
    }

    public List<TemplateRow> findActiveTemplates(String seasonId) {
        return jdbcTemplate.query("""
                        SELECT t.season_id, t.version, t.template_id, t.template_type, t.etag, t.status,
                               t.payload, t.updated_at
                        FROM season_templates t
                        JOIN template_seasons s
                          ON s.season_id = t.season_id AND s.active_version = t.version
                        WHERE t.season_id = ?
                        ORDER BY t.template_id
                        """,
                this::mapTemplate, seasonId);
    }

    public List<TemplateRow> findTemplatesByVersion(String seasonId, long version) {
        return jdbcTemplate.query("""
                        SELECT season_id, version, template_id, template_type, etag, status, payload, updated_at
                        FROM season_templates
                        WHERE season_id = ? AND version = ?
                        ORDER BY template_id
                        """,
                this::mapTemplate, seasonId, version);
    }

    private VersionRow mapVersion(ResultSet rs, int rowNum) throws SQLException {
        return new VersionRow(
                rs.getString("season_id"),
                rs.getLong("version"),
                rs.getString("etag"),
                rs.getString("status"),
                rs.getInt("template_count"),
                fromDb(rs, "created_at"),
                fromDb(rs, "updated_at"));
    }

    private TemplateRow mapTemplate(ResultSet rs, int rowNum) throws SQLException {
        return new TemplateRow(
                rs.getString("season_id"),
                rs.getLong("version"),
                rs.getString("template_id"),
                rs.getString("template_type"),
                rs.getString("etag"),
                rs.getString("status"),
                rs.getString("payload"),
                fromDb(rs, "updated_at"));
    }

    private static OffsetDateTime toDb(Instant instant) {
        return instant == null ? null : OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
    }

    private static Instant fromDb(ResultSet rs, String column) throws SQLException {
        OffsetDateTime value = rs.getObject(column, OffsetDateTime.class);
        return value == null ? null : value.toInstant();
    }
}
