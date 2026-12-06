package com.drct.sheets;

import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.function.ToIntFunction;
import java.util.stream.Collectors;

record ClubHighlights(List<Tournament> tournaments, List<Leader> batting, List<Leader> bowling,
                      int matchesWithStats, int completedMatches) {
    record Tournament(String name, String position, String played, String won, String lost, String points) {}
    record Leader(String player, int total) {}
    private record MatchPlayer(String matchId, String playerId) {}

    static ClubHighlights from(List<List<String>> tournamentRows, List<List<String>> performanceRows,
                               List<List<String>> matchRows) {
        var tournaments = tournamentRows.stream()
                .filter(row -> "Ongoing".equalsIgnoreCase(row.get(2).strip()) && !row.get(1).isBlank())
                .map(row -> new Tournament(row.get(1), row.get(3), row.get(4), row.get(5), row.get(6), row.get(7)))
                .sorted(Comparator.comparing(Tournament::name, String.CASE_INSENSITIVE_ORDER)).toList();
        var completed = matchRows.stream().filter(row -> "Completed".equalsIgnoreCase(row.get(5).strip()))
                .map(List::getFirst).collect(Collectors.toSet());
        var covered = new HashSet<String>();
        var entries = new HashSet<MatchPlayer>();
        var totals = new HashMap<String, Totals>();
        for (var row : performanceRows) {
            String matchId = row.getFirst().strip();
            String playerId = row.get(1).strip();
            String player = row.get(2).strip();
            if (!completed.contains(matchId) || playerId.isEmpty() || player.isEmpty()
                    || !entries.add(new MatchPlayer(matchId, playerId))) continue;
            covered.add(matchId);
            var playerTotals = totals.computeIfAbsent(playerId, ignored -> new Totals(player));
            playerTotals.runs += stat(row.get(3));
            playerTotals.wickets += stat(row.get(4));
        }
        return new ClubHighlights(tournaments, leaders(totals, total -> total.runs),
                leaders(totals, total -> total.wickets), covered.size(), completed.size());
    }

    private static int stat(String value) {
        try {
            return Math.max(0, Integer.parseInt(value.strip().replace(",", "")));
        } catch (NumberFormatException missingStat) {
            return 0;
        }
    }

    private static List<Leader> leaders(Map<String, Totals> totals, ToIntFunction<Totals> metric) {
        return totals.values().stream().map(total -> new Leader(total.player, metric.applyAsInt(total)))
                .filter(leader -> leader.total() > 0)
                .sorted(Comparator.comparingInt(Leader::total).reversed()
                        .thenComparing(Leader::player, String.CASE_INSENSITIVE_ORDER))
                .limit(5).toList();
    }

    private static final class Totals {
        private final String player;
        private int runs;
        private int wickets;

        private Totals(String player) {
            this.player = player;
        }
    }
}
