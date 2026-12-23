package com.animecommittee.cloud.save;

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
public class SaveRepository {

    private static final String COLUMNS =
            "id, player_id, slot, version, payload, payload_sha256, payload_bytes, device_id, created_at, updated_at";

    private final JdbcTemplate jdbcTemplate;

    public SaveRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public Optional<SaveRow> findByPlayerAndSlot(String playerId, String slot) {
        List<SaveRow> rows = jdbcTemplate.query(
                "SELECT " + COLUMNS + " FROM cloud_saves WHERE player_id = ? AND slot = ?",
                this::mapRow, playerId, slot);
        return rows.stream().findFirst();
    }

    public List<SaveRow> findByPlayer(String playerId) {
        return jdbcTemplate.query(
                "SELECT " + COLUMNS + " FROM cloud_saves WHERE player_id = ? ORDER BY slot",
                this::mapRow, playerId);
    }

    public void insert(SaveRow row) {
        jdbcTemplate.update("""
                        INSERT INTO cloud_saves
                            (id, player_id, slot, version, payload, payload_sha256, payload_bytes, device_id, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                row.id(), row.playerId(), row.slot(), row.version(), row.payload(), row.payloadSha256(),
                row.payloadBytes(), row.deviceId(), toDb(row.createdAt()), toDb(row.updatedAt()));
    }

    public int updateConditional(String playerId, String slot, long baseVersion, String payload, String payloadSha256,
                                 long payloadBytes, String deviceId, Instant updatedAt) {
        return jdbcTemplate.update("""
                        UPDATE cloud_saves
                        SET version = version + 1,
                            payload = ?,
                            payload_sha256 = ?,
                            payload_bytes = ?,
                            device_id = ?,
                            updated_at = ?
                        WHERE player_id = ? AND slot = ? AND version = ?
                        """,
                payload, payloadSha256, payloadBytes, deviceId, toDb(updatedAt), playerId, slot, baseVersion);
    }

    public int deleteByPlayerAndSlot(String playerId, String slot) {
        return jdbcTemplate.update("DELETE FROM cloud_saves WHERE player_id = ? AND slot = ?", playerId, slot);
    }

    public int deleteByPlayerAndSlotAndVersion(String playerId, String slot, long baseVersion) {
        return jdbcTemplate.update("DELETE FROM cloud_saves WHERE player_id = ? AND slot = ? AND version = ?",
                playerId, slot, baseVersion);
    }

    private SaveRow mapRow(ResultSet rs, int rowNum) throws SQLException {
        return new SaveRow(
                rs.getString("id"),
                rs.getString("player_id"),
                rs.getString("slot"),
                rs.getLong("version"),
                rs.getString("payload"),
                rs.getString("payload_sha256"),
                rs.getLong("payload_bytes"),
                rs.getString("device_id"),
                fromDb(rs, "created_at"),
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
