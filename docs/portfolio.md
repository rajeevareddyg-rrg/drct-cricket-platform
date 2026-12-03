# Portfolio walkthrough

Open the team site and show that scheduled fixtures and results come from the same backend the team uses. Sign in as an administrator on a synthetic instance. Create or choose a fixture, recharge a sample wallet and allocate the XI fees. Show the balance, the amount still due and the corresponding ledger lines. Post a partial payment and postpone the fixture so the observer can see the unpaid share clear and the paid portion return to the wallet.

The design keeps money as paise and records balanced postings with a unique key per operation. PostgreSQL row locks serialize competing operations for the same player while unrelated players can proceed. A fixture lock controls state transitions and a database trigger rejects edits to existing ledger rows. Spring Security checks roles at the API. Individual players retrieve a statement using their authenticated account mapping.

## Interview questions

- Why use a modular monolith for fee allocation? Explain the need to commit fixture state and ledger entries together.
- What happens when two fixtures allocate fees to the same player at once? Explain lock ordering and derivation of the remaining wallet balance.
- Why does a dues payment link to a fixture? Explain what cancellation must reverse.
- How would a client retry a payment after a timeout? Explain the request key and payload mismatch checks.
- How would this evolve for asynchronous email delivery? Describe an outbox in the same database transaction and an idempotent consumer.

Rajeeva Reddy Gosula supplied the business requirements. Codex implemented this checkpoint with AI assistance. Review the delivery status before representing the project as production deployed.
