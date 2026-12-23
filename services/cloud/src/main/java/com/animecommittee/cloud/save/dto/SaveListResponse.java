package com.animecommittee.cloud.save.dto;

import java.util.List;

public record SaveListResponse(String playerId, List<SaveRecordResponse> saves) {
}
