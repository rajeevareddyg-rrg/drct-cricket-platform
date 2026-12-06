package com.drct.sheets;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.List;
import org.junit.jupiter.api.Test;

class ClubHighlightsTest {
    @Test
    void ranksRecordedStatsOncePerPlayerAndCompletedMatch() {
        var tournaments = List.of(
                List.of("T1", "Cup", "Ongoing", "3rd", "2", "1", "1", "2"),
                List.of("T2", "Practice", "Historical", "", "1", "0", "1", ""));
        var matches = List.of(
                match("M1", "Completed"), match("M2", "Completed"),
                match("M3", "Scheduled"), match("M4", "Completed"));
        var performances = List.of(
                List.of("M1", "P1", "Player A", "51", ""),
                List.of("M1", "P1", "Player A", "51", ""),
                List.of("M2", "P1", "Player A (alias)", "10", "1"),
                List.of("M1", "P2", "Player B", "42", "4"),
                List.of("M1", "P3", "Player C", "30", "2"),
                List.of("M1", "P4", "Player D", "20", ""),
                List.of("M1", "P5", "Player E", "10", ""),
                List.of("M1", "P6", "Player F", "5", ""),
                List.of("M3", "P2", "Player B", "100", "6"));

        var highlights = ClubHighlights.from(tournaments, performances, matches);

        assertEquals(List.of(new ClubHighlights.Tournament("Cup", "3rd", "2", "1", "1", "2")),
                highlights.tournaments());
        assertEquals(new ClubHighlights.Leader("Player A", 61), highlights.batting().getFirst());
        assertEquals(5, highlights.batting().size());
        assertEquals(new ClubHighlights.Leader("Player B", 4), highlights.bowling().getFirst());
        assertEquals(2, highlights.matchesWithStats());
        assertEquals(3, highlights.completedMatches());
    }

    private static List<String> match(String id, String status) {
        return List.of(id, "", "", "", "", status);
    }
}
