package com.animecommittee.cloud.template;

import com.animecommittee.cloud.config.AppProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

@Component
@Order(Ordered.LOWEST_PRECEDENCE)
public class TemplateSeeder implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(TemplateSeeder.class);

    private final AppProperties properties;
    private final TemplateService templateService;

    public TemplateSeeder(AppProperties properties, TemplateService templateService) {
        this.properties = properties;
        this.templateService = templateService;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (!properties.getTemplates().isSeedEnabled()) {
            log.info("模板种子导入已禁用（TEMPLATE_SEED_ENABLED=false）");
            return;
        }
        String season = properties.getTemplates().getDefaultSeason();
        log.info("开始检查模板种子导入: season={}", season);
        templateService.seedFromRepository(season);
    }
}
