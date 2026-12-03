package com.drct.finance;

import java.security.Principal;
import java.util.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
class FinanceApi {
    private final LedgerService ledger;
    private final JdbcClient db;

    FinanceApi(LedgerService ledger, JdbcClient db) {
        this.ledger = ledger;
        this.db = db;
    }

    record Cash(long playerId, long amount, Long fixtureId, UUID requestId) {}
    record Statement(LedgerService.Balance balance, List<LedgerService.Movement> entries) {}

    @GetMapping("/finance/players/{id}")
    Statement statement(@PathVariable long id) {
        return new Statement(ledger.balance(id), ledger.statement(id));
    }

    @GetMapping("/me/statement")
    Statement mine(Principal principal) {
        long id = db.sql("SELECT player_id FROM app_user WHERE username = ? AND player_id IS NOT NULL")
                .param(principal.getName()).query(Long.class).optional()
                .orElseThrow(() -> new IllegalArgumentException("Account has no linked player"));
        return statement(id);
    }

    @PostMapping("/finance/cash")
    void cash(@RequestBody Cash entry, Principal principal) {
        ledger.cash(entry.playerId(), entry.amount(), entry.fixtureId(), entry.requestId(), principal.getName());
    }

    @PostMapping("/finance/fixtures/{id}/allocate")
    FeeAllocation.Allocation allocate(@PathVariable long id, @RequestBody List<FeeAllocation.Selection> players,
            Principal principal) {
        return ledger.allocate(id, players, principal.getName());
    }

    @PostMapping("/finance/fixtures/{id}/reverse")
    void reverse(@PathVariable long id, @RequestParam String status, Principal principal) {
        ledger.reverse(id, status, principal.getName());
    }
}
