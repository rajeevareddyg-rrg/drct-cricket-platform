package com.drct.sheets;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.time.LocalDate;
import java.util.List;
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

    private List<String> fixture(String id, String date, String status) {
        return List.of(id, date, "", "", "", status);
    }
}
