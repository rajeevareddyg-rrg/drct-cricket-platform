package com.drct.sheets;

import com.fasterxml.jackson.databind.JsonNode;
import com.google.auth.oauth2.ServiceAccountCredentials;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

@RestController
class LiveSheetController {
    private static final String READ_ONLY = "https://www.googleapis.com/auth/spreadsheets.readonly";
    private static final List<Sheet> TEAM = List.of(
            new Sheet("Squad", "Squad", "S", List.of(
                    "Player ID", "Player Name", "Squad Status", "Team Role", "Matches Played")),
            new Sheet("Matches", "Matches", "AC", List.of(
                    "Match ID", "Match Date", "Opponent", "Venue", "Competition",
                    "Match Status", "Result", "DRCT Score", "Opposition Score")));
    private static final List<Sheet> FINANCE = List.of(
            new Sheet("Payment Entry", "Payments", "L", List.of(
                    "Payment ID", "Receipt Date", "Player Name", "Match ID", "Amount", "Verification Status")),
            new Sheet("Wallet Entry", "Wallet history", "P", List.of(
                    "Transaction ID", "Transaction Date", "Player Name", "Transaction Type",
                    "Amount", "Match ID", "Verification Status")),
            new Sheet("💳 PLAYER WALLET", "Wallet balances", "M", List.of(
                    "Player ID", "Player", "Current Wallet", "Total Outstanding", "Wallet Status")));

    private final RestClient sheets;
    private final String spreadsheetId;
    private final ServiceAccountCredentials credentials;
    private final boolean invalidCredentials;

    LiveSheetController(@Value("${DRCT_GOOGLE_SHEET_ID:}") String spreadsheetId,
            @Value("${DRCT_GOOGLE_SERVICE_ACCOUNT_JSON:}") String accountJson) {
        this.spreadsheetId = spreadsheetId.strip();
        ServiceAccountCredentials parsed = null;
        boolean invalid = false;
        if (!accountJson.isBlank()) {
            try {
                parsed = (ServiceAccountCredentials) ServiceAccountCredentials.fromStream(
                        new ByteArrayInputStream(accountJson.getBytes(StandardCharsets.UTF_8)))
                        .createScoped(List.of(READ_ONLY));
            } catch (IOException | IllegalArgumentException ex) {
                invalid = true;
                org.slf4j.LoggerFactory.getLogger(LiveSheetController.class)
                        .warn("Invalid Google Sheets service account credential; live Sheet reads are unavailable.");
            }
        }
        credentials = parsed;
        invalidCredentials = invalid;
        var http = java.net.http.HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
        var requests = new JdkClientHttpRequestFactory(http);
        requests.setReadTimeout(Duration.ofSeconds(10));
        sheets = RestClient.builder().baseUrl("https://sheets.googleapis.com/v4").requestFactory(requests).build();
    }

    @GetMapping("/api/v1/team/live-sheet")
    ResponseEntity<Snapshot> team() {
        return read(TEAM);
    }

    @GetMapping("/api/v1/finance/live-sheet")
    ResponseEntity<Snapshot> finance() {
        return read(FINANCE);
    }

    private ResponseEntity<Snapshot> read(List<Sheet> sources) {
        if (invalidCredentials) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "The Google Sheets credential is incomplete or invalid.");
        }
        if (credentials == null || spreadsheetId.isEmpty()) {
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new Snapshot(false, null, List.of()));
        }
        try {
            credentials.refreshIfExpired();
            JsonNode response = sheets.get().uri(builder -> {
                builder.path("/spreadsheets/{id}/values:batchGet").queryParam("valueRenderOption", "FORMATTED_VALUE");
                var variables = new java.util.HashMap<String, String>(Map.of("id", spreadsheetId));
                for (int i = 0; i < sources.size(); i++) {
                    builder.queryParam("ranges", "{range" + i + "}");
                    Sheet source = sources.get(i);
                    variables.put("range" + i, "'" + source.tab() + "'!A:" + source.endColumn());
                }
                return builder.build(variables);
            }).headers(headers -> headers.setBearerAuth(credentials.getAccessToken().getTokenValue()))
                    .retrieve().body(JsonNode.class);
            JsonNode ranges = response == null ? null : response.path("valueRanges");
            if (ranges == null || ranges.size() != sources.size()) {
                throw new IllegalStateException("Unexpected Sheets response");
            }
            List<Table> tables = new ArrayList<>();
            for (int i = 0; i < sources.size(); i++) {
                tables.add(toTable(sources.get(i), ranges.get(i).path("values")));
            }
            return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                    .body(new Snapshot(true, Instant.now(), tables));
        } catch (IOException | RestClientException | IllegalStateException failure) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "The live Google Sheet could not be read.");
        }
    }

    private Table toTable(Sheet source, JsonNode values) {
        JsonNode headers = values.path(0);
        List<Integer> indices = source.headers().stream().map(label -> {
            for (int i = 0; i < headers.size(); i++) {
                if (label.equals(headers.path(i).asText())) return i;
            }
            throw new IllegalStateException("Missing sheet column");
        }).toList();
        List<List<String>> rows = new ArrayList<>();
        for (int i = 1; i < values.size(); i++) {
            JsonNode row = values.path(i);
            if (!row.path(indices.getFirst()).asText("").isBlank()) {
                rows.add(indices.stream().map(index -> row.path(index).asText("")).toList());
            }
        }
        return new Table(source.label(), source.headers(), rows);
    }

    private record Sheet(String tab, String label, String endColumn, List<String> headers) {}
    record Table(String name, List<String> headers, List<List<String>> rows) {}
    record Snapshot(boolean configured, Instant checkedAt, List<Table> tables) {}
}
