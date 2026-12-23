package com.animecommittee.cloud.template;

import java.time.Instant;

public record SeasonState(
        String seasonId,
        long activeVersion,
        String activeEtag,
        Instant updatedAt
) {
}
