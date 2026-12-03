# Security

Keep credentials in environment variables or a secret manager. Provision accounts through an authenticated super admin and use HTTPS with secure cookies when operating outside localhost. Report vulnerabilities privately to the repository maintainer after publication. Include the impacted version, the component and any relevant logs with sensitive values removed.

The current version is intended for isolated demonstrations. Production prerequisites include login rate limiting, account recovery, centralized session revocation, environment security scans and backup verification.
