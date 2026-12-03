package com.drct.finance;

import static com.drct.finance.FeeAllocation.Rate.*;
import static org.junit.jupiter.api.Assertions.*;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.LongStream;
import org.junit.jupiter.api.Test;

class FeeAllocationTest {
    private List<FeeAllocation.Selection> starters() {
        return new ArrayList<>(LongStream.rangeClosed(1, 11)
                .mapToObj(id -> new FeeAllocation.Selection(id, true, STANDARD, 0)).toList());
    }

    @Test void standardRoundingAllocatesEveryPaise() {
        var allocation = FeeAllocation.calculate(850_000, starters());
        assertEquals(850_000, allocation.charges().stream().mapToLong(FeeAllocation.Charge::paise).sum());
        assertEquals(0, allocation.teamSharePaise());
        assertEquals(77_273, allocation.charges().getFirst().paise());
        assertEquals(77_272, allocation.charges().getLast().paise());
    }

    @Test void discountsAndImpactContributionLeaveExplicitTeamShare() {
        var players = starters();
        players.set(0, new FeeAllocation.Selection(1, true, FIXED, 50_000));
        players.set(1, new FeeAllocation.Selection(2, true, EXEMPT, 0));
        players.add(new FeeAllocation.Selection(12, false, HALF, 0));

        var allocation = FeeAllocation.calculate(850_000, players);
        assertEquals(50_000, allocation.charges().getFirst().paise());
        assertEquals(0, allocation.charges().get(1).paise());
        assertEquals(38_636, allocation.charges().getLast().paise());
        assertEquals(65_910, allocation.teamSharePaise());
    }

    @Test void rejectsDuplicatePlayersAndOversubscription() {
        var players = starters();
        players.add(new FeeAllocation.Selection(1, false, HALF, 0));
        assertThrows(IllegalArgumentException.class, () -> FeeAllocation.calculate(850_000, players));
        players.set(11, new FeeAllocation.Selection(12, false, HALF, 0));
        assertThrows(IllegalArgumentException.class, () -> FeeAllocation.calculate(850_000, players));
    }
}
