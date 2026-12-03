package com.drct.sheets;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;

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

    private List<String> fixture(String id, String date, String status) {
        return List.of(id, date, "", "", "", status);
    }
}
