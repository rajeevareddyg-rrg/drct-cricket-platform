package com.drct.sheets;

import com.fasterxml.jackson.databind.JsonNode;
import com.google.auth.oauth2.ServiceAccountCredentials;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import org.springframework.jdbc.core.simple.JdbcClient;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeFormatterBuilder;
import java.time.format.DateTimeParseException;
import java.time.format.ResolverStyle;
import java.util.Comparator;
import java.util.Locale;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.client.HttpClientErrorException;
import java.security.Principal;
import java.util.UUID;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

@RestController
class LiveSheetController {
    private static final Sheet MATCH_DAY = new Sheet("Match Day", "Match Day", "H", List.of(
            "Request ID", "Match ID", "Player ID", "Availability", "Selection", "Updated At", "Updated By"));
    private static final ZoneId TEAM_ZONE = ZoneId.of("Asia/Kolkata");
    private static final DateTimeFormatter MATCH_DATE = new DateTimeFormatterBuilder()
            .parseCaseInsensitive().appendPattern("dd-MMM-uu").toFormatter(Locale.ENGLISH)
            .withResolverStyle(ResolverStyle.STRICT);
    private static final String WRITE_SCOPE = "https://www.googleapis.com/auth/spreadsheets";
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
                    "Player ID", "Player", "Current Wallet", "Total Outstanding", "Wallet Status",
                    "Wallet Used", "Direct Paid")),
            new Sheet("Matches", "Match finance", "AC", List.of(
                    "Match ID", "Match Date", "Opponent", "Account Stage", "Match Cost", "Player Charges",
                    "Fees Covered", "Outstanding", "Team Funding Gap", "Cost Verified", "Receipt Issues")));

    private static final Sheet MATCH_CONTROL = new Sheet("Match Control", "Match Control", "G", List.of(
            "Request ID", "Match ID", "Vote Deadline", "Published XI", "Impact Player", "Updated At", "Updated By"));
    private static final Sheet PLAYER_LINKS = new Sheet("Portal Accounts", "Portal Accounts", "B",
            List.of("Username", "Player ID"));
    private static final List<Sheet> PERSONAL_FINANCE = List.of(FINANCE.get(2),
            new Sheet("💰 MATCH FEE TRACKER", "Match fees", "L", List.of(
                    "Player ID", "Match ID", "Date", "Tournament", "Match Charge", "Direct Paid",
                    "Total Paid", "Still Owed", "How Payment Was Covered")),
            new Sheet("Wallet Entry", "Wallet history", "P", List.of(
                    "Player ID", "Transaction ID", "Transaction Date", "Transaction Type", "Amount", "Match ID")),
            new Sheet("Payment Entry", "Direct payments", "L", List.of(
                    "Player ID", "Payment ID", "Receipt Date", "Match ID", "Amount", "Verification Status")));

    private final RestClient sheets;
    private final JdbcClient db;
    private final String spreadsheetId;
    private final ServiceAccountCredentials credentials;
    private final boolean invalidCredentials;
    private final boolean writesEnabled;

    LiveSheetController(@Value("${DRCT_GOOGLE_SHEET_ID:}") String spreadsheetId,
            @Value("${DRCT_GOOGLE_SERVICE_ACCOUNT_JSON:}") String accountJson,
            @Value("${DRCT_SHEET_WRITES_ENABLED:false}") boolean writesEnabled, JdbcClient db) {
        this.db = db;
        this.writesEnabled = writesEnabled;
        this.spreadsheetId = spreadsheetId.strip();
        ServiceAccountCredentials parsed = null;
        boolean invalid = false;
        if (!accountJson.isBlank()) {
            try {
                parsed = (ServiceAccountCredentials) ServiceAccountCredentials.fromStream(
                        new ByteArrayInputStream(accountJson.getBytes(StandardCharsets.UTF_8)))
                        .createScoped(List.of(writesEnabled ? WRITE_SCOPE : READ_ONLY));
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

    @GetMapping("/api/v1/public/club")
    ResponseEntity<PublicClub> publicClub() {
        var snapshot = read(writesEnabled ? List.of(TEAM.get(1), TEAM.getFirst(), MATCH_CONTROL)
                : List.of(TEAM.get(1), TEAM.getFirst())).getBody();
        if (snapshot == null || !snapshot.configured()) return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore()).body(new PublicClub(List.of(), List.of(), List.of(), List.of()));
        var matches = snapshot.tables().getFirst().rows();
        var byId = new java.util.HashMap<String, List<String>>();
        matches.forEach(row -> byId.put(row.getFirst(), row));
        var upcoming = snapshot.availabilityMatchIds().stream().map(byId::get)
                .map(LiveSheetController::publicMatch).toList();
        var results = matches.stream().filter(row -> "Completed".equalsIgnoreCase(row.get(5).strip()))
                .filter(row -> parseMatchDate(row.get(1)) != null)
                .sorted(Comparator.comparing((List<String> row) -> parseMatchDate(row.get(1))).reversed())
                .map(LiveSheetController::publicMatch).toList();
        var squad = snapshot.tables().get(1);
        var names = new java.util.HashMap<String, String>();
        squad.rows().forEach(row -> names.put(row.getFirst(), row.get(1)));
        var players = squad.rows().stream().filter(row -> !"Inactive".equalsIgnoreCase(row.get(2).strip()))
                .map(row -> new PublicPlayer(row.get(1), row.get(3), row.get(4))).toList();
        var lineups = new ArrayList<PublicLineup>();
        if (writesEnabled) {
            for (var match : upcoming) {
                var control = latestControl(snapshot.tables().get(2), match.id());
                if (control.get(3).isBlank()) continue;
                var starters = java.util.Arrays.stream(control.get(3).split(","))
                        .map(String::strip).filter(names::containsKey).map(names::get).toList();
                if (!starters.isEmpty()) {
                    lineups.add(new PublicLineup(match.id(), starters, names.getOrDefault(control.get(4), "")));
                }
            }
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new PublicClub(upcoming, results, players, lineups));
    }

    private static LocalDate parseMatchDate(String value) {
        try { return LocalDate.parse(value.strip(), MATCH_DATE); }
        catch (DateTimeParseException invalidDate) { return null; }
    }

    private static PublicMatch publicMatch(List<String> row) {
        return new PublicMatch(row.getFirst(), row.get(1), row.get(2), row.get(3), row.get(4),
                row.get(6), row.get(7), row.get(8));
    }

    record PublicClub(List<PublicMatch> upcoming, List<PublicMatch> results,
                      List<PublicPlayer> squad, List<PublicLineup> lineups) {}
    record PublicPlayer(String name, String role, String matchesPlayed) {}
    record PublicLineup(String matchId, List<String> starters, String impact) {}
    record PublicMatch(String id, String date, String opponent, String venue, String competition,
                       String result, String teamScore, String opponentScore) {}

    private static final Sheet TOURNAMENTS = new Sheet("🏆 TOURNAMENTS", "Tournaments", "R", List.of(
            "Tournament ID", "Tournament Name", "Status", "Result / Position", "Played", "Won", "Lost", "Points"));
    private static final Sheet LEADER_STATS = new Sheet("PLAYER PERFORMANCE", "Leaderboard", "Z", List.of(
            "Match ID", "Player ID", "Player", "Runs", "Wickets"));

    @GetMapping("/api/v1/public/highlights")
    ResponseEntity<ClubHighlights> publicHighlights() {
        var snapshot = read(List.of(TOURNAMENTS, LEADER_STATS, TEAM.get(1))).getBody();
        var highlights = snapshot == null || !snapshot.configured()
                ? new ClubHighlights(List.of(), List.of(), List.of(), 0, 0)
                : ClubHighlights.from(snapshot.tables().get(0).rows(), snapshot.tables().get(1).rows(),
                        snapshot.tables().get(2).rows());
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(highlights);
    }

    @GetMapping("/api/v1/public/matches/{matchId}/performances")
    ResponseEntity<List<PublicPerformance>> publicPerformances(
            @org.springframework.web.bind.annotation.PathVariable String matchId) {
        var source = new Sheet("PLAYER PERFORMANCE", "Player performance", "Z", List.of(
                "Match ID", "Player", "Runs", "Balls", "Overs", "Runs Conceded", "Wickets",
                "Catches", "Stumpings", "Run-outs", "Player of Match"));
        var snapshot = read(List.of(source)).getBody();
        List<PublicPerformance> rows = snapshot == null || !snapshot.configured() ? List.of()
                : snapshot.tables().getFirst().rows().stream()
                        .filter(row -> matchId.equals(row.getFirst()) && !row.get(1).isBlank())
                        .map(row -> new PublicPerformance(row.get(1), row.get(2), row.get(3),
                                row.get(4), row.get(5), row.get(6), row.get(7), row.get(8), row.get(9), row.get(10)))
                        .toList();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(rows);
    }

    record PublicPerformance(String player, String runs, String balls, String overs, String conceded,
                             String wickets, String catches, String stumpings, String runOuts, String playerOfMatch) {}

    @GetMapping("/api/v1/public/balance-summary")
    ResponseEntity<PublicBalanceSummary> publicBalanceSummary() {
        var snapshot = read(List.of(FINANCE.get(2))).getBody();
        if (snapshot == null || !snapshot.configured()) {
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).build();
        }
        var wallet = snapshot.tables().getFirst();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new PublicBalanceSummary(
                publicBalances(wallet, "Total Outstanding"), publicBalances(wallet, "Current Wallet")));
    }

    private static List<PublicBalance> publicBalances(Table wallet, String column) {
        int playerIndex = wallet.headers().indexOf("Player");
        int amountIndex = wallet.headers().indexOf(column);
        var balances = new ArrayList<PublicBalance>();
        for (var row : wallet.rows()) {
            try {
                String amount = row.get(amountIndex).replaceAll("[₹,\\s]", "");
                long paise = new java.math.BigDecimal(amount).movePointRight(2).longValueExact();
                if (paise > 0) {
                    String name = row.get(playerIndex).strip();
                    if (name.isEmpty()) throw new NumberFormatException();
                    balances.add(new PublicBalance(name, paise));
                }
            } catch (NumberFormatException | ArithmeticException invalid) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                        "The balance summary could not be calculated from the workbook.");
            }
        }
        return balances.stream().sorted(Comparator.comparingLong(PublicBalance::value).reversed()
                .thenComparing(PublicBalance::name, String.CASE_INSENSITIVE_ORDER)).toList();
    }

    record PublicBalanceSummary(List<PublicBalance> outstanding, List<PublicBalance> wallets) {}
    record PublicBalance(String name, long value) {}

    @GetMapping("/api/v1/team/live-sheet")
    ResponseEntity<Snapshot> team() {
        return read(writesEnabled ? List.of(TEAM.get(0), TEAM.get(1), MATCH_DAY, MATCH_CONTROL) : TEAM);
    }

    @GetMapping("/api/v1/finance/live-sheet")
    ResponseEntity<Snapshot> finance() {
        return read(FINANCE);
    }

    @GetMapping("/api/v1/me/live-player")
    ResponseEntity<PlayerPortal> myPortal(Principal actor) {
        Snapshot data = read(List.of(PLAYER_LINKS, TEAM.get(0), TEAM.get(1), MATCH_DAY, MATCH_CONTROL)).getBody();
        if (!data.configured()) return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new PlayerPortal(false, false, List.of(), List.of()));
        String playerId = linkedPlayer(data.tables().getFirst(), actor.getName());
        if (playerId == null) return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new PlayerPortal(true, false, List.of(), List.of()));
        requireSquadPlayer(data.tables().get(1), playerId);

        var matchRows = data.tables().get(2).rows();
        var myEvents = new java.util.HashMap<String, List<String>>();
        for (var row : data.tables().get(3).rows()) {
            if (playerId.equals(row.get(2))) myEvents.put(row.get(1), row);
        }
        var fixtures = new ArrayList<PlayerFixture>();
        for (String matchId : activePlayer(data.tables().get(1), playerId) ? data.availabilityMatchIds() : List.<String>of()) {
            var row = matchRows.stream().filter(match -> match.getFirst().equals(matchId)).findFirst().orElseThrow();
            var event = myEvents.get(matchId);
            var control = latestControl(data.tables().get(4), matchId);
            String published = control.get(3);
            String selection = published.isBlank() ? "Lineup pending"
                    : List.of(published.split(",")).contains(playerId) ? "Playing XI"
                    : playerId.equals(control.get(4)) ? "Impact" : "Not selected";
            fixtures.add(new PlayerFixture(matchId, row.get(1), row.get(2), row.get(3), row.get(4),
                    event == null ? "Unconfirmed" : event.get(3), selection, control.get(2), votingClosed(control)));
        }
        var finance = read(PERSONAL_FINANCE).getBody().tables().stream()
                .map(table -> new Table(table.name(), table.headers().subList(1, table.headers().size()),
                        table.rows().stream().filter(row -> playerId.equals(row.getFirst()))
                                .map(row -> row.subList(1, row.size())).toList()))
                .toList();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new PlayerPortal(true, true, fixtures, finance));
    }

    @PostMapping("/api/v1/me/live-player/availability")
    synchronized ResponseEntity<Void> saveMyAvailability(@RequestBody PlayerAvailability update, Principal actor) {
        if (update.requestId() == null || update.matchId() == null || update.availability() == null
                || !List.of("Available", "Maybe", "Unavailable").contains(update.availability())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose Available, Maybe or Unavailable.");
        }
        Snapshot data = read(List.of(PLAYER_LINKS, TEAM.get(0), MATCH_DAY, MATCH_CONTROL)).getBody();
        if (!data.configured()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        String playerId = linkedPlayer(data.tables().getFirst(), actor.getName());
        if (playerId == null) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Your account is not linked to a player.");
        requireSquadPlayer(data.tables().get(1), playerId);
        String selection = "Unselected";
        for (var row : data.tables().get(2).rows()) {
            if (row.getFirst().equals(update.requestId().toString())
                    && row.get(1).equals(update.matchId()) && row.get(2).equals(playerId)
                    && row.get(3).equals(update.availability()) && row.get(6).equals(actor.getName())) {
                return ResponseEntity.noContent().build();
            }
            if (row.get(1).equals(update.matchId()) && row.get(2).equals(playerId)) selection = row.get(4);
        }
        if (!activePlayer(data.tables().get(1), playerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This player is inactive in the Squad.");
        }
        if (votingClosed(latestControl(data.tables().get(3), update.matchId()))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Voting has closed for this match.");
        }
        if ("Unavailable".equals(update.availability())) selection = "Unselected";
        return saveMatchDay(new MatchDayUpdate(update.requestId(), update.matchId(), playerId, update.availability(), selection), actor);
    }

    static String linkedPlayer(Table links, String username) {
        var matches = links.rows().stream().filter(row -> username.equals(row.getFirst())).toList();
        if (matches.isEmpty()) return null;
        String id = matches.getFirst().get(1);
        if (matches.size() != 1 || id.isBlank() || links.rows().stream().filter(row -> id.equals(row.get(1))).count() != 1) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Ask a club administrator to correct the player account link.");
        }
        return id;
    }

    private void requireSquadPlayer(Table squad, String playerId) {
        if (squad.rows().stream().filter(row -> playerId.equals(row.getFirst())).count() != 1) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Ask a club administrator to check the linked Squad player ID.");
        }
    }

    record PlayerAvailability(UUID requestId, String matchId, String availability) {}
    record PlayerFixture(String id, String date, String opponent, String venue, String competition,
                         String availability, String selection, String deadline, boolean votingClosed) {}
    record PlayerPortal(boolean configured, boolean linked, List<PlayerFixture> fixtures, List<Table> wallet) {}

    @PostMapping("/api/v1/team/live-sheet/match-day")
    synchronized ResponseEntity<Void> saveMatchDay(@RequestBody MatchDayUpdate update, Principal actor) {
        requireWrites();
        if (update.requestId() == null || update.matchId() == null || update.playerId() == null
                || update.availability() == null || update.selection() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose a match, player, availability and selection.");
        }
        return saveMatchDayChanges(update.matchId(), Map.of(update.playerId(), update.requestId().toString()),
                update.availability(), update.selection(), actor);
    }

    @PostMapping("/api/v1/team/live-sheet/match-day/bulk")
    synchronized ResponseEntity<Void> saveBulkMatchDay(@RequestBody BulkMatchDayUpdate update, Principal actor) {
        requireWrites();
        if (update.requestId() == null || update.matchId() == null || update.playerIds() == null
                || update.playerIds().isEmpty() || update.playerIds().size() > 500
                || (update.availability() == null && update.selection() == null)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose players and a change to apply.");
        }
        var requests = new java.util.LinkedHashMap<String, String>();
        for (String playerId : update.playerIds()) {
            if (playerId == null || playerId.isBlank() || requests.containsKey(playerId)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose distinct squad players.");
            }
            String key = update.requestId() + "|" + playerId;
            requests.put(playerId, UUID.nameUUIDFromBytes(key.getBytes(StandardCharsets.UTF_8)).toString());
        }
        return saveMatchDayChanges(update.matchId(), requests, update.availability(), update.selection(), actor);
    }

    private ResponseEntity<Void> saveMatchDayChanges(String matchId, Map<String, String> requests,
            String availability, String selection, Principal actor) {
        if ((availability != null && !List.of("Available", "Maybe", "Unavailable", "Unconfirmed").contains(availability))
                || (selection != null && !List.of("Unselected", "Playing XI", "Impact").contains(selection))
                || ("Unavailable".equals(availability) && selection != null && !"Unselected".equals(selection))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose a valid availability and selection.");
        }

        Snapshot snapshot = team().getBody();
        if (snapshot == null || !snapshot.configured()) throw new ResponseStatusException(HttpStatus.BAD_GATEWAY);
        var events = planMatchDayChanges(snapshot, matchId, requests, availability, selection, actor.getName());
        if (events.isEmpty()) return ResponseEntity.noContent().build();
        return appendRows("'Match Day'!A:G", events);
    }

    static List<List<String>> planMatchDayChanges(Snapshot snapshot, String matchId, Map<String, String> requests,
            String availability, String selection, String actor) {
        var tables = snapshot.tables();
        var latest = new java.util.HashMap<String, List<String>>();
        var priorRequests = new java.util.HashMap<String, List<String>>();
        for (var row : tables.get(2).rows()) {
            if (priorRequests.putIfAbsent(row.getFirst(), row) != null) continue;
            if (row.get(1).equals(matchId)) latest.put(row.get(2), row);
        }

        int alreadySaved = 0;
        for (var entry : requests.entrySet()) {
            var prior = priorRequests.get(entry.getValue());
            if (prior == null) continue;
            if (!prior.get(1).equals(matchId) || !prior.get(2).equals(entry.getKey()) || !prior.get(6).equals(actor)
                    || (availability != null && !prior.get(3).equals(availability))
                    || (selection != null && !prior.get(4).equals(selection))) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "This request ID was already used for another update.");
            }
            alreadySaved++;
        }
        if (alreadySaved == requests.size()) return List.of();
        if (alreadySaved > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Some updates already exist. Refresh Match Day before saving again.");
        }

        var squad = tables.getFirst();
        var squadIds = squad.rows().stream().map(List::getFirst).collect(java.util.stream.Collectors.toSet());
        if (!squadIds.containsAll(requests.keySet())
                || tables.get(1).rows().stream().noneMatch(row -> row.getFirst().equals(matchId))) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "The match or player no longer exists in the workbook.");
        }
        if (!snapshot.availabilityMatchIds().contains(matchId)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Availability is closed for this fixture.");
        }
        var activePlayers = squad.rows().stream().filter(row -> !"Inactive".equalsIgnoreCase(row.get(2).strip()))
                .map(List::getFirst).collect(java.util.stream.Collectors.toSet());
        if (!activePlayers.containsAll(requests.keySet())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "One or more players are no longer active in the Squad.");
        }
        latest.keySet().retainAll(activePlayers);
        var events = new ArrayList<List<String>>();
        String updatedAt = Instant.now().toString();
        for (var entry : requests.entrySet()) {
            String playerId = entry.getKey();
            var prior = latest.get(playerId);
            String response = availability != null ? availability : prior == null ? "Unconfirmed" : prior.get(3);
            String assignment = selection != null ? selection : prior == null ? "Unselected" : prior.get(4);
            if ("Unavailable".equals(response)) {
                if (selection != null && !"Unselected".equals(selection)) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "Mark unavailable players available before adding them to the lineup.");
                }
                assignment = "Unselected";
            }
            var event = List.of(entry.getValue(), matchId, playerId, response, assignment, updatedAt, actor);
            latest.put(playerId, event);
            events.add(event);
        }
        if (latest.values().stream().filter(row -> "Playing XI".equals(row.get(4))).count() > 11
                || latest.values().stream().filter(row -> "Impact".equals(row.get(4))).count() > 1) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "A match can have up to eleven starters and one impact player.");
        }
        return events;
    }

    @PostMapping("/api/v1/team/live-sheet/squad")
    synchronized ResponseEntity<Void> updateSquad(@RequestBody SquadChange change) {
        requireWrites();
        String action = change.action() == null ? "" : change.action();
        if (!List.of("add", "remove", "restore").contains(action)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose a valid squad action.");
        }
        try {
            credentials.refreshIfExpired();
            JsonNode response = sheets.get().uri(builder -> builder.path("/spreadsheets/{id}/values/{range}")
                            .build(spreadsheetId, "'Squad'!A1:D500"))
                    .headers(headers -> headers.setBearerAuth(credentials.getAccessToken().getTokenValue()))
                    .retrieve().body(JsonNode.class);
            JsonNode rows = response == null ? null : response.path("values");
            if (rows == null || !rows.isArray()) throw new IllegalStateException("Missing Squad data");
            for (int column = 0; column < 4; column++) {
                if (!TEAM.getFirst().headers().get(column).equals(rows.path(0).path(column).asText())) {
                    throw new IllegalStateException("Unexpected Squad layout");
                }
            }
            String range;
            List<String> values;
            if ("add".equals(action)) {
                String name = change.name() == null ? "" : change.name().strip();
                String role = change.role() == null ? "" : change.role().strip();
                if (name.isEmpty() || name.length() > 100 || role.length() > 60) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a player name and an optional role.");
                }
                int highest = 0;
                for (int i = 1; i < rows.size(); i++) {
                    var row = rows.path(i);
                    if (name.equalsIgnoreCase(row.path(1).asText().strip())) {
                        throw new ResponseStatusException(HttpStatus.CONFLICT, "This name is already in the Squad. Check the inactive list to restore a player.");
                    }
                    String id = row.path(0).asText();
                    if (id.matches("DRCT-P[0-9]{1,8}")) highest = Math.max(highest, Integer.parseInt(id.substring(6)));
                }
                int nextRow = rows.size() + 1;
                if (nextRow > 500) throw new ResponseStatusException(HttpStatus.CONFLICT, "The Squad has reached its current worksheet limit.");
                range = "'Squad'!A" + nextRow + ":D" + nextRow;
                values = List.of(String.format(Locale.ROOT, "DRCT-P%03d", highest + 1), name, "Active", role);
            } else {
                int found = 0;
                for (int i = 1; i < rows.size(); i++) {
                    String id = rows.path(i).path(0).asText();
                    if (!id.isBlank() && id.equals(change.playerId())) {
                        if (found != 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "Duplicate player IDs in Squad.");
                        found = i + 1;
                    }
                }
                if (found == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "The player is no longer in the Squad.");
                range = "'Squad'!C" + found;
                values = List.of("remove".equals(action) ? "Inactive" : "Active");
            }
            sheets.put().uri(builder -> builder.path("/spreadsheets/{id}/values/{range}")
                            .queryParam("valueInputOption", "RAW").build(spreadsheetId, range))
                    .headers(headers -> headers.setBearerAuth(credentials.getAccessToken().getTokenValue()))
                    .body(Map.of("values", List.of(values))).retrieve().toBodilessEntity();
            return ResponseEntity.noContent().build();
        } catch (HttpClientErrorException.Forbidden denied) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "The workbook connection needs edit access.");
        } catch (IOException | RestClientException | IllegalStateException failure) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "The workbook did not confirm the squad change.");
        }
    }

    record SquadChange(String action, String playerId, String name, String role) {}

    private static boolean activePlayer(Table squad, String playerId) {
        return squad.rows().stream().anyMatch(row -> row.getFirst().equals(playerId) && !"Inactive".equalsIgnoreCase(row.get(2).strip()));
    }

    private ResponseEntity<Void> append(String range, List<String> event) {
        return appendRows(range, List.of(event));
    }

    private ResponseEntity<Void> appendRows(String range, List<List<String>> events) {
        try {
            credentials.refreshIfExpired();
            sheets.post().uri(builder -> builder.path("/spreadsheets/{id}/values/{range}:append")
                            .queryParam("valueInputOption", "RAW")
                            .queryParam("insertDataOption", "INSERT_ROWS")
                            .build(spreadsheetId, range))
                    .headers(headers -> headers.setBearerAuth(credentials.getAccessToken().getTokenValue()))
                    .body(Map.of("values", events)).retrieve().toBodilessEntity();
            return ResponseEntity.noContent().build();
        } catch (HttpClientErrorException.Forbidden denied) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "The workbook connection needs edit access.");
        } catch (IOException | RestClientException failure) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "The workbook did not confirm the update. Retry this submission.");
        }
    }

    record MatchDayUpdate(UUID requestId, String matchId, String playerId, String availability, String selection) {}
    record BulkMatchDayUpdate(UUID requestId, String matchId, List<String> playerIds, String availability, String selection) {}

    static List<String> latestControl(Table table, String matchId) {
        List<String> result = java.util.Collections.nCopies(7, "");
        for (var row : table.rows()) if (row.get(1).equals(matchId)) result = row;
        return result;
    }

    private static boolean votingClosed(List<String> control) {
        if (control.get(2).isBlank()) return false;
        try { return !Instant.now().isBefore(Instant.parse(control.get(2))); }
        catch (DateTimeParseException malformed) { return true; }
    }

    @PostMapping("/api/v1/team/live-sheet/match-control")
    synchronized ResponseEntity<Void> updateMatchControl(@RequestBody ControlUpdate update, Principal actor) {
        requireWrites();
        if (update.requestId() == null || update.matchId() == null
                || !List.of("deadline", "publish").contains(update.action() == null ? "" : update.action())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose a valid match action.");
        }
        var data = team().getBody();
        var table = data.tables().get(3);
        for (var row : table.rows()) {
            if (row.getFirst().equals(update.requestId().toString())) {
                if (!row.get(1).equals(update.matchId()) || !row.get(6).equals(actor.getName())) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "This request ID is already in use.");
                }
                return ResponseEntity.noContent().build();
            }
        }
        if (!data.availabilityMatchIds().contains(update.matchId())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This fixture is closed.");
        }
        var prior = latestControl(table, update.matchId());
        String deadline = prior.get(2), lineup = prior.get(3), impact = prior.get(4);
        if ("deadline".equals(update.action())) {
            if (update.deadline() == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a voting deadline.");
            deadline = update.deadline().toString();
        } else {
            var draft = new java.util.LinkedHashMap<String, String>();
            for (var row : data.tables().get(2).rows()) {
                if (row.get(1).equals(update.matchId())) draft.put(row.get(2), row.get(4));
            }
            draft.keySet().removeIf(id -> !activePlayer(data.tables().getFirst(), id));
            var starters = draft.entrySet().stream().filter(e -> e.getValue().equals("Playing XI")).map(Map.Entry::getKey).toList();
            var impacts = draft.entrySet().stream().filter(e -> e.getValue().equals("Impact")).map(Map.Entry::getKey).toList();
            if (starters.size() != 11 || impacts.size() > 1) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Select eleven starters and at most one impact player.");
            }
            for (String player : starters) requireSquadPlayer(data.tables().get(0), player);
            if (!impacts.isEmpty()) requireSquadPlayer(data.tables().get(0), impacts.getFirst());
            lineup = String.join(",", starters);
            impact = impacts.isEmpty() ? "" : impacts.getFirst();
        }
        return append("'Match Control'!A:G", List.of(update.requestId().toString(), update.matchId(), deadline,
                lineup, impact, Instant.now().toString(), actor.getName()));
    }

    @PostMapping("/api/v1/users/live-player-link")
    synchronized ResponseEntity<Void> linkAccount(@RequestBody AccountLink link) {
        requireWrites();
        if (link.username() == null || link.playerId() == null || link.username().isBlank() || link.playerId().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a portal username and select a player.");
        }
        if (!db.sql("SELECT EXISTS (SELECT 1 FROM app_user WHERE username = ? AND role = 'PLAYER' AND enabled)")
                .param(link.username()).query(Boolean.class).single()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "The enabled player account was not found.");
        }
        var data = read(List.of(PLAYER_LINKS, TEAM.get(0))).getBody();
        requireSquadPlayer(data.tables().get(1), link.playerId());
        var links = data.tables().getFirst();
        if (link.playerId().equals(linkedPlayer(links, link.username()))) return ResponseEntity.noContent().build();
        if (links.rows().stream().anyMatch(row -> row.getFirst().equals(link.username()) || row.get(1).equals(link.playerId()))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "The username or player already has an account link.");
        }
        return append("'Portal Accounts'!A:B", List.of(link.username(), link.playerId()));
    }

    private void requireWrites() {
        if (!writesEnabled || credentials == null || spreadsheetId.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Workbook writes are unavailable.");
        }
    }

    record ControlUpdate(UUID requestId, String matchId, String action, Instant deadline) {}
    record AccountLink(String username, String playerId) {}

    private ResponseEntity<Snapshot> read(List<Sheet> sources) {
        if (invalidCredentials) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "The Google Sheets credential is incomplete or invalid.");
        }
        if (credentials == null || spreadsheetId.isEmpty()) {
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new Snapshot(false, null, List.of(), List.of()));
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
                    .body(new Snapshot(true, Instant.now(), tables, tables.stream()
                            .filter(table -> table.name().equals("Matches")).findFirst()
                            .map(table -> availabilityMatchIds(table.rows(), LocalDate.now(TEAM_ZONE)))
                            .orElseGet(List::of)));
        } catch (IOException | RestClientException | IllegalStateException failure) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "The live Google Sheet could not be read.");
        }
    }

    static List<String> availabilityMatchIds(List<List<String>> rows, LocalDate today) {
        var upcoming = new ArrayList<Map.Entry<String, LocalDate>>();
        for (var row : rows) {
            String status = row.get(5).strip();
            if (!status.equalsIgnoreCase("Scheduled") && !status.equalsIgnoreCase("Upcoming")) continue;
            try {
                LocalDate date = LocalDate.parse(row.get(1).strip(), MATCH_DATE);
                if (!date.isBefore(today)) upcoming.add(Map.entry(row.getFirst(), date));
            } catch (DateTimeParseException invalidDate) {
                // An undated fixture cannot open availability.
            }
        }
        upcoming.sort(Comparator.comparing(Map.Entry::getValue));
        return upcoming.stream().map(Map.Entry::getKey).toList();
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
    record Snapshot(boolean configured, Instant checkedAt, List<Table> tables, List<String> availabilityMatchIds) {}
}
