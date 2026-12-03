package com.drct.finance;

import java.util.*;

public final class FeeAllocation {
    private FeeAllocation() {}

    public enum Rate { STANDARD, FIXED, EXEMPT, HALF }
    public record Selection(long playerId, boolean playing, Rate rate, long fixedPaise) {
        public Selection {
            Objects.requireNonNull(rate);
            if (playerId <= 0 || fixedPaise < 0 || (rate != Rate.FIXED && fixedPaise != 0)) {
                throw new IllegalArgumentException("Invalid fee selection");
            }
        }
    }
    public record Charge(long playerId, long paise) {}
    public record Allocation(List<Charge> charges, long teamSharePaise) {}

    public static Allocation calculate(long cost, List<Selection> selection) {
        if (cost < 0 || selection.stream().filter(Selection::playing).count() != 11
                || selection.size() > 22
                || selection.stream().map(Selection::playerId).distinct().count() != selection.size()) {
            throw new IllegalArgumentException("Provide eleven unique starters and up to eleven substitutes");
        }
        long standard = cost / 11;
        long remainder = cost % 11;
        long total = 0;
        var charges = new ArrayList<Charge>();
        for (var player : selection.stream().sorted(Comparator.comparingLong(Selection::playerId)).toList()) {
            long baseline = player.playing() ? standard + (remainder-- > 0 ? 1 : 0) : 0;
            long charge = switch (player.rate()) {
                case STANDARD -> baseline;
                case FIXED -> player.fixedPaise();
                case EXEMPT -> 0;
                case HALF -> standard / 2;
            };
            if (charge > cost - total) {
                throw new IllegalArgumentException("Player contributions exceed match cost");
            }
            total += charge;
            charges.add(new Charge(player.playerId(), charge));
        }
        return new Allocation(List.copyOf(charges), cost - total);
    }
}
