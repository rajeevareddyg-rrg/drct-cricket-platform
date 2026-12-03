# Operations

Operate local demonstrations with synthetic data. The public API includes active squad names and fixture results. Player contact details and financial entries are excluded from public responses. Before enabling real data, review publication consent, automate backups and test restoring them in an isolated database.

Recommended AWS baseline for evaluation is a small container host behind HTTPS, private PostgreSQL with automated backups and private S3 with narrowly scoped access. Use GitHub OIDC for deployments after confirming the account, budget and deployment target. For a lower-cost initial deployment, evaluate one host with an instance-local reverse proxy and a managed PostgreSQL service against the cost of a load balancer. Infrastructure code, pricing, DNS and monitoring require an authorized target and remain pending.

For a database recovery drill, restore the latest backup to a separate database, run Flyway compatibility checks and compare balances and fixture totals before any cutover. Preserve the ledger history. Roll forward with a compensating entry or a compatible migration when modifications have already reached the database.

For a local outage, run `docker compose ps` and `docker compose logs app db`. Check application readiness at `/actuator/health`. Check the configured datasource and Flyway output before restarting. For login errors, verify the instance’s cookie settings and bootstrap account configuration.

## Baseline cost estimate

AWS lists a 2 GB Lightsail Linux host with a public IPv4 address at $12 per month and an encrypted 2 GB managed database at $30 per month. The two services total $42 per month or $504 per year before tax, domain registration, storage, email, monitoring and applicable overages. Actual cloud spend for this checkpoint is $0. Verify Mumbai region availability and pricing before approving resources. [AWS Lightsail pricing](https://aws.amazon.com/lightsail/pricing/)
