package com.animecommittee.cloud.save;

import com.animecommittee.cloud.save.dto.SaveListResponse;
import com.animecommittee.cloud.save.dto.SaveRecordResponse;
import com.animecommittee.cloud.save.dto.SaveUploadRequest;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/saves")
public class SaveController {

    private final SaveService service;

    public SaveController(SaveService service) {
        this.service = service;
    }

    @RequestMapping(value = "/{playerId}/{slot}", method = {RequestMethod.PUT, RequestMethod.POST})
    public ResponseEntity<SaveRecordResponse> upload(@PathVariable String playerId, @PathVariable String slot,
                                                     @Valid @RequestBody SaveUploadRequest request) {
        return ResponseEntity.ok(service.upload(playerId, slot, request));
    }

    @GetMapping("/{playerId}/{slot}")
    public ResponseEntity<SaveRecordResponse> get(@PathVariable String playerId, @PathVariable String slot) {
        return ResponseEntity.ok(service.get(playerId, slot));
    }

    @GetMapping("/{playerId}")
    public ResponseEntity<SaveListResponse> list(@PathVariable String playerId,
                                                 @RequestParam(defaultValue = "false") boolean includePayload) {
        return ResponseEntity.ok(service.list(playerId, includePayload));
    }

    @DeleteMapping("/{playerId}/{slot}")
    public ResponseEntity<Void> delete(@PathVariable String playerId, @PathVariable String slot,
                                       @RequestParam(required = false) Long baseVersion) {
        service.delete(playerId, slot, baseVersion);
        return ResponseEntity.noContent().build();
    }
}
