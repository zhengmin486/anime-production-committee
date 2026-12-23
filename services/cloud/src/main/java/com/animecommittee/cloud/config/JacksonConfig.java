package com.animecommittee.cloud.config;

import com.fasterxml.jackson.core.StreamReadConstraints;
import com.fasterxml.jackson.databind.DeserializationFeature;
import org.springframework.boot.autoconfigure.jackson.Jackson2ObjectMapperBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class JacksonConfig {

    @Bean
    public Jackson2ObjectMapperBuilderCustomizer jacksonCustomizer(AppProperties properties) {
        long requestBytes = Math.max(1_000_000L, properties.getHttp().getMaxRequestBytes());
        int maxStringLength = (int) Math.min(Integer.MAX_VALUE, requestBytes * 2);
        return builder -> builder.postConfigurer(mapper -> {
            mapper.getFactory().setStreamReadConstraints(StreamReadConstraints.builder()
                    .maxNestingDepth(128)
                    .maxStringLength(maxStringLength)
                    .maxNumberLength(1000)
                    .build());
            mapper.enable(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY);
            mapper.enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS);
        });
    }
}
