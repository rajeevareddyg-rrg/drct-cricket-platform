package com.drct.sheets;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class LiveSheetControllerTest {
    @Test
    void opensOnlyScheduledFixturesOnOrAfterTheClubDate() {
        var rows = List.of(
                fixture("later", "27-Dec-26", "Scheduled"),
                fixture("stale", "22-Nov-26", "Scheduled"),
                fixture("complete", "05-Dec-26", "Completed"),
                fixture("postponed", "05-Dec-26", "Postponed"),
                fixture("invalid", "31-Nov-26", "Scheduled"),
                fixture("today", "03-Dec-26", "Scheduled"),
                fixture("next", "05-Dec-26", "Scheduled"));
        assertEquals(List.of("today", "next", "later"),
                LiveSheetController.availabilityMatchIds(rows, LocalDate.of(2026, 12, 3)));
    }

    @Test
    void resolvesOnlyExactUnambiguousPlayerLinks() {
        var headers = List.of("Username", "Player ID");
        var valid = new LiveSheetController.Table("Portal Accounts", headers,
                List.of(List.of("player-a", "P1"), List.of("player-b", "P2")));
        assertEquals("P1", LiveSheetController.linkedPlayer(valid, "player-a"));
        assertNull(LiveSheetController.linkedPlayer(valid, "Player-A"));
        assertNull(LiveSheetController.linkedPlayer(valid, "unlinked"));

        var sharedId = new LiveSheetController.Table("Portal Accounts", headers,
                List.of(List.of("player-a", "P1"), List.of("player-b", "P1")));
        var duplicateName = new LiveSheetController.Table("Portal Accounts", headers,
                List.of(List.of("player-a", "P1"), List.of("player-a", "P2")));
        assertThrows(ResponseStatusException.class, () -> LiveSheetController.linkedPlayer(sharedId, "player-a"));
        assertThrows(ResponseStatusException.class, () -> LiveSheetController.linkedPlayer(duplicateName, "player-a"));
    }

    @Test
    void bulkLineupChangesPreserveResponsesAndRetryWithoutDuplicateRows() {
        var squad = List.of(List.of("P1", "One", "Active"), List.of("P2", "Two", "Active"));
        var existing = List.of(List.of("prior", "M1", "P1", "Maybe", "Unselected", "", "captain"));
        var requests = Map.of("P1", "new1", "P2", "new2");
        var changes = LiveSheetController.planMatchDayChanges(matchDay(squad, existing),
                "M1", requests, null, "Playing XI", "captain");
        assertEquals(List.of("Maybe", "Playing XI"), changes.stream().filter(row -> row.get(2).equals("P1"))
                .findFirst().orElseThrow().subList(3, 5));
        assertEquals(List.of("Unconfirmed", "Playing XI"), changes.stream().filter(row -> row.get(2).equals("P2"))
                .findFirst().orElseThrow().subList(3, 5));
        assertEquals(List.of(), LiveSheetController.planMatchDayChanges(matchDay(squad, changes),
                "M1", requests, null, "Playing XI", "captain"));
    }

    @Test
    void bulkRejectsAnOverfullLineupAndUnselectsUnavailablePlayers() {
        var squad = java.util.stream.IntStream.rangeClosed(1, 12)
                .mapToObj(index -> List.of("P" + index, "Player " + index, "Active")).toList();
        var starters = java.util.stream.IntStream.rangeClosed(1, 10)
                .mapToObj(index -> List.of("prior" + index, "M1", "P" + index, "Available", "Playing XI", "", "captain"))
                .toList();
        var snapshot = matchDay(squad, starters);
        assertThrows(ResponseStatusException.class, () -> LiveSheetController.planMatchDayChanges(snapshot,
                "M1", Map.of("P11", "new11", "P12", "new12"), null, "Playing XI", "captain"));
        var changes = LiveSheetController.planMatchDayChanges(snapshot,
                "M1", Map.of("P1", "new1", "P2", "new2"), "Unavailable", null, "captain");
        assertEquals(2, changes.size());
        assertEquals(List.of("Unavailable", "Unselected"), changes.getFirst().subList(3, 5));
        assertEquals(List.of("Unavailable", "Unselected"), changes.getLast().subList(3, 5));
    }

    private LiveSheetController.Snapshot matchDay(List<List<String>> squad, List<List<String>> events) {
        return new LiveSheetController.Snapshot(true, null, List.of(
                new LiveSheetController.Table("Squad", List.of(), squad),
                new LiveSheetController.Table("Matches", List.of(), List.of(fixture("M1", "12-Dec-26", "Upcoming"))),
                new LiveSheetController.Table("Match Day", List.of(), events)), List.of("M1"));
    }

    private List<String> fixture(String id, String date, String status) {
        return List.of(id, date, "", "", "", status);
    }
}
