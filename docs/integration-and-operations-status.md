# Integration and Operations Status

This document separates configured local infrastructure from integrations that have actually been implemented and verified.

## Local infrastructure

| Capability | Current evidence | Status |
|---|---|---|
| PostgreSQL | Docker Compose service; API health reports database connectivity | Local verified |
| Redis | Docker Compose service is configured | Container configured; application usage not verified |
| API and web containers | Docker Compose `fullstack` profile | Local verified |
| FastAPI analytics | Health endpoint and automated tests | Local verified |
| Background worker | No verified worker implementation found during the project audit | Not implemented/verified |
| Object storage | No verified production provider integration | Not implemented/verified |
| Video streaming | No verified production provider integration | Not implemented/verified |
| Email/calendar | No verified production provider integration | Not implemented/verified |
| Payment gateway | No verified production provider integration | Not implemented/verified |

## Production requirements not evidenced

The local project checks do not prove production deployment. The following still require separate evidence:

- Public DNS and deployed application URLs
- HTTPS certificates and reverse-proxy configuration
- Production-grade secret management and credential rotation
- Private database networking and access restrictions
- Automated backups and a tested restore
- Centralized logs, metrics, alerts and monitoring
- External provider credentials, webhook verification and sandbox/live tests
- CI workflow execution on the hosted GitHub repository

## Safe claims

Describe PostgreSQL, API, web and analytics as locally tested. Describe Redis only as configured unless application usage is demonstrated. Describe external integrations as absent or mock/sandbox only where the implementation and tests support that statement. Do not describe this local environment as production-ready.