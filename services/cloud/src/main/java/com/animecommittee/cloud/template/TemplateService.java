package com.animecommittee.cloud.template;

import com.animecommittee.cloud.common.ApiException;
import com.animecommittee.cloud.common.ValidationUtils;
import com.animecommittee.cloud.config.AppProperties;
import com.animecommittee.cloud.template.dto.TemplateBundleResponse;
import com.animecommittee.cloud.template.dto.TemplateItemRequest;
import com.animecommittee.cloud.template.dto.TemplateItemResponse;
import com.animecommittee.cloud.template.dto.TemplatePublishRequest;
import com.animecommittee.cloud.template.dto.TemplateValidationResponse;
import com.animecommittee.cloud.template.dto.TemplateVersionSummary;
import com.animecommittee.cloud.template.dto.TemplateVersionsResponse;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class TemplateService {

    private static final Logger log = LoggerFactory.getLogger(TemplateService.class);

    private final TemplateRepository repository;
    private final TemplateValidator validator;
    private final ObjectMapper objectMapper;
    private final AppProperties properties;
    private final TransactionTemplate transactionTemplate;
    private final ConcurrentHashMap<String, Object> seasonLocks = new ConcurrentHashMap<>();

    public TemplateService(TemplateRepository repository, TemplateValidator validator, ObjectMapper objectMapper,
                           AppProperties properties, PlatformTransactionManager transactionManager) {
        this.repository = repository;
        this.validator = validator;
        this.objectMapper = objectMapper;
        this.properties = properties;
        this.transactionTemplate = new TransactionTemplate(transactionManager);
    }

    public ActiveResult getActive(String seasonId, String ifNoneMatch, Long since) {
        String season = ValidationUtils.requireSeason(seasonId);
        if (since != null && since < 0) {
            throw ApiException.badRequest("INVALID_PARAMETER", "since 不能为负数",
                    Map.of("details", Map.of("field", "since")));
        }
        VersionRow active = repository.findActiveVersion(season)
                .orElseThrow(() -> ApiException.notFound("TEMPLATE_SEASON_NOT_FOUND", "该赛季没有已发布模板"));
        String quoted = quoteEtag(active.etag());
        if (ifNoneMatch != null && matchesEtag(ifNoneMatch, active.etag())) {
            return new ActiveResult(true, null, quoted);
        }
        if (since != null && since >= active.version()) {
            return new ActiveResult(true, null, quoted);
        }
        List<TemplateRow> rows = repository.findActiveTemplates(season);
        TemplateBundleResponse bundle = toBundle(active, rows);
        return new ActiveResult(false, bundle, quoted);
    }

    public TemplateValidationResponse validate(String seasonId, TemplatePublishRequest request) {
        String season = ValidationUtils.requireSeason(seasonId);
        TemplateValidator.ValidatedBundle bundle = validator.validateBundle(season, request.getTemplates());
        return new TemplateValidationResponse(true, season, bundle.templates().size(), bundle.etag(), bundle.counts());
    }

    public TemplateBundleResponse publish(String seasonId, TemplatePublishRequest request) {
        String season = ValidationUtils.requireSeason(seasonId);
        TemplateValidator.ValidatedBundle bundle = validator.validateBundle(season, request.getTemplates());
        Object lock = seasonLocks.computeIfAbsent(season, key -> new Object());
        synchronized (lock) {
            try {
                TemplateBundleResponse result = transactionTemplate.execute(status -> {
                    repository.lockSeason(season);
                    Optional<SeasonState> current = repository.findSeason(season);
                    if (request.getExpectedVersion() != null) {
                        long currentVersion = current.map(SeasonState::activeVersion).orElse(0L);
                        if (currentVersion != request.getExpectedVersion()) {
                            throw ApiException.conflict("TEMPLATE_VERSION_CONFLICT",
                                    "模板版本冲突：当前 active 版本为 " + currentVersion + "，期望版本为 "
                                            + request.getExpectedVersion(),
                                    Map.of("details", Map.of("expectedVersion", request.getExpectedVersion(),
                                            "activeVersion", currentVersion)));
                        }
                    }
                    long nextVersion = repository.maxVersion(season) + 1;
                    Instant now = Instant.now();
                    repository.insertVersion(new VersionRow(season, nextVersion, bundle.etag(), "draft",
                            bundle.templates().size(), now, now));
                    for (TemplateValidator.ValidatedTemplate template : bundle.templates()) {
                        repository.insertTemplate(new TemplateRow(season, nextVersion, template.templateId(),
                                template.type(), template.etag(), "draft", template.canonicalPayload(), now));
                    }
                    if (current.isPresent()) {
                        long oldVersion = current.get().activeVersion();
                        repository.updateVersionStatus(season, oldVersion, "draft", now);
                        repository.updateTemplatesStatus(season, oldVersion, "draft", now);
                    }
                    repository.updateVersionStatus(season, nextVersion, "active", now);
                    repository.updateTemplatesStatus(season, nextVersion, "active", now);
                    repository.upsertSeason(season, nextVersion, bundle.etag(), now);
                    return toBundle(season, nextVersion, bundle.etag(), "active", now, bundle.templates());
                });
                if (result == null) {
                    throw new IllegalStateException("模板发布事务未返回结果");
                }
                return result;
            } catch (DuplicateKeyException exception) {
                throw ApiException.conflict("TEMPLATE_PUBLISH_CONFLICT", "并发发布模板冲突，请重试",
                        Map.of("details", Map.of("seasonId", season)));
            }
        }
    }

    public TemplateVersionsResponse listVersions(String seasonId) {
        String season = ValidationUtils.requireSeason(seasonId);
        List<VersionRow> rows = repository.listVersions(season);
        if (rows.isEmpty()) {
            throw ApiException.notFound("TEMPLATE_SEASON_NOT_FOUND", "该赛季没有已发布模板");
        }
        List<TemplateVersionSummary> versions = new ArrayList<>();
        for (VersionRow row : rows) {
            versions.add(new TemplateVersionSummary(row.version(), row.etag(), row.status(), row.templateCount(),
                    row.createdAt(), row.updatedAt()));
        }
        return new TemplateVersionsResponse(season, versions);
    }

    public TemplateBundleResponse getVersion(String seasonId, long version) {
        String season = ValidationUtils.requireSeason(seasonId);
        if (version < 1) {
            throw ApiException.badRequest("INVALID_PARAMETER", "version 必须大于等于 1",
                    Map.of("details", Map.of("field", "version")));
        }
        VersionRow row = repository.findVersion(season, version)
                .orElseThrow(() -> ApiException.notFound("TEMPLATE_VERSION_NOT_FOUND", "模板版本不存在"));
        List<TemplateRow> templates = repository.findTemplatesByVersion(season, version);
        return toBundle(row, templates);
    }

    public void seedFromRepository(String seasonId) {
        String season = ValidationUtils.requireSeason(seasonId);
        Path dir = resolveSeedDir(properties.getTemplates().getSeedDir());
        if (dir == null) {
            log.warn("未找到模板种子目录（TEMPLATE_SEED_DIR），跳过种子导入");
            return;
        }
        if (repository.hasActiveVersion(season)) {
            log.info("模板赛季 {} 已存在 active 版本，跳过种子导入", season);
            return;
        }
        List<TemplateItemRequest> items = new ArrayList<>();
        items.addAll(loadSeedFile(dir, "project_templates.json", "project"));
        items.addAll(loadSeedFile(dir, "event_templates.json", "event"));
        items.addAll(loadSeedFile(dir, "resume_templates.json", "resume"));
        if (items.isEmpty()) {
            log.warn("模板种子目录 {} 中没有可用模板，跳过导入", dir);
            return;
        }
        TemplatePublishRequest request = new TemplatePublishRequest();
        request.setTemplates(items);
        request.setExpectedVersion(0L);
        try {
            TemplateBundleResponse published = publish(season, request);
            log.info("模板种子导入完成: season={}, version={}, templates={}, etag={}, dir={}",
                    season, published.version(), published.templateCount(), published.etag(), dir);
        } catch (ApiException exception) {
            if ("TEMPLATE_VERSION_CONFLICT".equals(exception.getCode()) && repository.hasActiveVersion(season)) {
                log.info("模板种子并发导入已由其他实例完成，跳过: season={}", season);
                return;
            }
            throw exception;
        }
    }

    private List<TemplateItemRequest> loadSeedFile(Path dir, String fileName, String type) {
        Path file = dir.resolve(fileName);
        if (!Files.isRegularFile(file)) {
            log.warn("模板种子文件不存在，跳过: {}", file);
            return List.of();
        }
        try {
            JsonNode root = objectMapper.readTree(file.toFile());
            JsonNode templates = root.get("templates");
            if (templates == null || !templates.isArray()) {
                throw new IllegalStateException(fileName + " 缺少 templates 数组");
            }
            List<TemplateItemRequest> items = new ArrayList<>();
            for (JsonNode node : templates) {
                if (!node.isObject()) {
                    throw new IllegalStateException(fileName + " 的 templates 中存在非对象条目");
                }
                String templateId = node.path("template_id").asText("");
                if (templateId.isBlank()) {
                    throw new IllegalStateException(fileName + " 存在缺少 template_id 的模板");
                }
                TemplateItemRequest item = new TemplateItemRequest();
                item.setTemplateId(templateId);
                item.setType(type);
                item.setPayload(node);
                items.add(item);
            }
            return items;
        } catch (IOException exception) {
            throw new IllegalStateException("读取模板种子文件失败: " + file, exception);
        }
    }

    private Path resolveSeedDir(String configured) {
        List<String> candidates = new ArrayList<>();
        if (configured != null && !configured.isBlank()) {
            candidates.add(configured.trim());
        }
        candidates.add("../../content/templates");
        candidates.add("../content/templates");
        candidates.add("content/templates");
        for (String candidate : candidates) {
            Path path = Path.of(candidate).toAbsolutePath().normalize();
            if (Files.isDirectory(path) && Files.isRegularFile(path.resolve("project_templates.json"))) {
                return path;
            }
        }
        return null;
    }

    private TemplateBundleResponse toBundle(VersionRow version, List<TemplateRow> rows) {
        List<TemplateItemResponse> templates = new ArrayList<>();
        for (TemplateRow row : rows) {
            templates.add(new TemplateItemResponse(row.seasonId(), row.templateId(), row.templateType(),
                    row.version(), row.etag(), row.status(), row.updatedAt(), parsePayload(row.payload())));
        }
        return new TemplateBundleResponse(version.seasonId(), version.version(), version.etag(), version.status(),
                version.templateCount(), version.updatedAt(), templates);
    }

    private TemplateBundleResponse toBundle(String season, long version, String etag, String status, Instant updatedAt,
                                            List<TemplateValidator.ValidatedTemplate> templates) {
        List<TemplateItemResponse> items = new ArrayList<>();
        for (TemplateValidator.ValidatedTemplate template : templates) {
            items.add(new TemplateItemResponse(season, template.templateId(), template.type(), version,
                    template.etag(), status, updatedAt, template.payload()));
        }
        return new TemplateBundleResponse(season, version, etag, status, items.size(), updatedAt, items);
    }

    private JsonNode parsePayload(String payload) {
        try {
            return objectMapper.readTree(payload);
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("模板 JSON 损坏", exception);
        }
    }

    private static boolean matchesEtag(String header, String etag) {
        for (String candidate : header.split(",")) {
            String value = candidate.trim();
            if (value.equals("*")) {
                return true;
            }
            if (value.startsWith("W/")) {
                value = value.substring(2).trim();
            }
            if (value.length() >= 2 && value.startsWith("\"") && value.endsWith("\"")) {
                value = value.substring(1, value.length() - 1);
            }
            if (value.equals(etag)) {
                return true;
            }
        }
        return false;
    }

    public static String quoteEtag(String etag) {
        return "\"" + etag + "\"";
    }

    public record ActiveResult(boolean notModified, TemplateBundleResponse bundle, String quotedEtag) {
    }
}
