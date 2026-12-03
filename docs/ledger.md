# Fee allocations and wallet ledger

All money is integer paise. Standard fees divide the cost among eleven starters, with rounding paise assigned in stable player-ID order. An individual selection can supply a fixed amount, an exemption or a half fee. Team share is cost less player charges. Allocations above the match cost fail before posting. The portal currently exposes standard selection. The API supports the overrides.

```mermaid
erDiagram
  PLAYER ||--o{ LEDGER : owns
  FIXTURE o|--o{ LEDGER : associates
  PLAYER o|--o| APP_USER : links
```

| Operation | Cash | Wallet liability | Receivable | Fee revenue |
|---|---:|---:|---:|---:|
| Wallet recharge | +A | +A | 0 | 0 |
| Match charge | 0 | −W | +D | +(W+D) |
| Match dues payment | +A | 0 | −A | 0 |
| Match reversal | 0 | +(fee−unpaid) | −unpaid | −fee |

The database checks that cash plus receivable equals wallet liability plus fee revenue for each row. Balances are derived from ledger entries. Direct payments link to a fixture so a reversal clears only that fixture’s unpaid balance. Previously paid portions return to the player wallet. Concurrent allocations lock the fixture then lock player rows in ascending ID order. Cash entries lock the affected player and use a unique request key. Cancellation and postponement are terminal in the current implementation. A rescheduled match requires a new fixture.

The ledger covers collections and player liabilities. Expense accounting, external refunds, manual financial reversals and bank reconciliation remain pending.
