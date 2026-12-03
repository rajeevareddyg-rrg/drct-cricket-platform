# Spreadsheet migration

The live Team Management System workbook is the migration candidate. Its sheets distinguish squad and match records, receipts, wallet movements, match fees and audit checks. Earlier website and workbook backups are historical references. The header mapping was inspected. No real rows were copied into this repository or written back to the workbook.

| Workbook tab | Source identity | Destination |
|---|---|---|
| Squad | Player ID | Player and private linkage |
| Matches | Match ID | Fixture with retained external identifier |
| Payment Entry | Payment ID | Cash movement tied to a player and optionally a match |
| Wallet Entry | Transaction ID | Wallet charge, credit or reversal |
| Payment Audit | Correlates with source receipt | Migration review and audit trail |

Run `python3 scripts/migration_dry_run.py --squad Squad.csv --matches Matches.csv --payments PaymentEntry.csv --wallet WalletEntry.csv` using private CSV exports. It reports missing and duplicate identifiers, possible duplicate squad names, invalid minor-unit amounts and broken references. Use normalized rupee amount columns without currency symbols. It produces aggregate counts and performs no writes.

Before loading a verified snapshot, match receipts to associated wallet movements to avoid recording the same recharge twice, resolve named player aliases and reconcile the sum of validated wallet balances, per-fixture dues and cash receipts. Opening balances, expense reconciliation and the database importer remain pending.

The read-only source check on 2 December 2026 found 39 squad rows, 26 match rows, 31 payment entries and 19 wallet entries in the inspected ranges. All populated rows had unique primary IDs. Every referenced player and nonblank match ID in the inspected payment and wallet rows resolved. These checks establish reference integrity. They leave duplicate people, duplicate receipts and balance reconciliation open.
