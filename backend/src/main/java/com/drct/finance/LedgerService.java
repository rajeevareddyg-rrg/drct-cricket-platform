package com.drct.finance;

import java.util.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class LedgerService {
    private final JdbcClient db;

    public LedgerService(JdbcClient db) {
        this.db = db;
    }

    public record Balance(long wallet, long dues) {}
    public record Movement(long id, String kind, Long fixtureId, long walletDelta,
            long duesDelta, long cashDelta, long revenueDelta) {}
    private record Fixture(long cost, String status, Long allocated) {}
    private record Refund(long player, long wallet, long dues, long revenue) {}

    public Balance balance(long player) {
        return db.sql("""
                SELECT coalesce(sum(wallet_delta),0) AS wallet, coalesce(sum(dues_delta),0) AS dues
                FROM ledger WHERE player_id = ?
                """).param(player).query(Balance.class).single();
    }

    public List<Movement> statement(long player) {
        return db.sql("""
                SELECT id, kind, fixture_id, wallet_delta, dues_delta, cash_delta, revenue_delta
                FROM ledger WHERE player_id = ? ORDER BY id DESC LIMIT 200
                """).param(player).query(Movement.class).list();
    }

    @Transactional
    public void cash(long player, long amount, Long fixture, UUID request, String actor) {
        if (amount <= 0 || amount > 1_000_000_000L || request == null) {
            throw new IllegalArgumentException("Provide a positive amount and request ID");
        }
        lockPlayer(player);
        boolean recharge = fixture == null;
        String kind = recharge ? "RECHARGE" : "DIRECT_PAYMENT";
        String key = "cash:" + player + ":" + request;
        var existing = db.sql("""
                SELECT id, kind, fixture_id, wallet_delta, dues_delta, cash_delta, revenue_delta
                FROM ledger WHERE request_key = ?
                """).param(key).query(Movement.class).optional();
        if (existing.isPresent()) {
            var entry = existing.get();
            if (!entry.kind().equals(kind) || entry.cashDelta() != amount || !Objects.equals(entry.fixtureId(), fixture)) {
                throw new IllegalArgumentException("Request ID already has different payment details");
            }
            return;
        }
        if (!recharge && amount > matchDues(player, fixture)) {
            throw new IllegalArgumentException("Payment exceeds outstanding dues");
        }
        append(key, kind, player, fixture, recharge ? amount : 0, recharge ? 0 : -amount, amount, 0, actor);
    }

    @Transactional
    public FeeAllocation.Allocation allocate(long fixtureId, List<FeeAllocation.Selection> players, String actor) {
        var fixture = lockFixture(fixtureId);
        if (fixture.allocated() != null || !fixture.status().equals("SCHEDULED")) {
            throw new IllegalArgumentException("Fixture is unavailable for fee allocation");
        }
        var allocation = FeeAllocation.calculate(fixture.cost(), players);
        for (var charge : allocation.charges()) {
            lockPlayer(charge.playerId());
            long deduction = Math.min(balance(charge.playerId()).wallet(), charge.paise());
            append("fee:" + fixtureId + ":" + charge.playerId(), "MATCH_FEE", charge.playerId(), fixtureId,
                    -deduction, charge.paise() - deduction, 0, charge.paise(), actor);
        }
        db.sql("UPDATE fixture SET allocation_paise = ? WHERE id = ?")
                .params(fixture.cost() - allocation.teamSharePaise(), fixtureId).update();
        return allocation;
    }

    @Transactional
    public void reverse(long fixtureId, String status, String actor) {
        if (!List.of("CANCELLED", "POSTPONED").contains(status)) {
            throw new IllegalArgumentException("Choose cancellation or postponement");
        }
        var fixture = lockFixture(fixtureId);
        if (fixture.status().equals(status)) {
            return;
        }
        if (!fixture.status().equals("SCHEDULED")) {
            throw new IllegalArgumentException("Only scheduled fixtures can be reversed");
        }
        var fees = db.sql("""
                SELECT player_id AS player, wallet_delta AS wallet, dues_delta AS dues, revenue_delta AS revenue
                FROM ledger WHERE fixture_id = ? AND kind = 'MATCH_FEE' ORDER BY player_id
                """).param(fixtureId).query(Refund.class).list();
        for (var fee : fees) {
            lockPlayer(fee.player());
            long unpaid = matchDues(fee.player(), fixtureId);
            append("reverse:" + fixtureId + ":" + fee.player(), "MATCH_REVERSAL", fee.player(), fixtureId,
                    fee.revenue() - unpaid, -unpaid, 0, -fee.revenue(), actor);
        }
        db.sql("UPDATE fixture SET status = ? WHERE id = ?").params(status, fixtureId).update();
    }

    private long matchDues(long player, long fixture) {
        return db.sql("""
                SELECT coalesce(sum(dues_delta),0) FROM ledger WHERE player_id = ? AND fixture_id = ?
                """).params(player, fixture).query(Long.class).single();
    }

    private Fixture lockFixture(long id) {
        return db.sql("SELECT cost_paise AS cost, status, allocation_paise AS allocated FROM fixture WHERE id = ? FOR NO KEY UPDATE")
                .param(id).query(Fixture.class).optional()
                .orElseThrow(() -> new IllegalArgumentException("Unknown fixture"));
    }

    private void lockPlayer(long id) {
        db.sql("SELECT id FROM player WHERE id = ? FOR UPDATE").param(id).query(Long.class).optional()
                .orElseThrow(() -> new IllegalArgumentException("Unknown player"));
    }

    private void append(String key, String kind, long player, Long fixture, long wallet,
            long dues, long cash, long revenue, String actor) {
        db.sql("""
                INSERT INTO ledger(request_key,kind,player_id,fixture_id,wallet_delta,dues_delta,cash_delta,revenue_delta,actor)
                VALUES(:key,:kind,:player,:fixture,:wallet,:dues,:cash,:revenue,:actor)
                """).param("key", key).param("kind", kind).param("player", player).param("fixture", fixture)
                .param("wallet", wallet).param("dues", dues).param("cash", cash).param("revenue", revenue)
                .param("actor", actor).update();
    }
}
