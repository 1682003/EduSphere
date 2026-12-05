# EduSphere LMS

Full-stack Learning Management System.

## Technology
- Next.js, React, TypeScript
- Node.js, Express
- Python, FastAPI, Pydantic
- PostgreSQL, Prisma
- Redis
- Docker Compose
- Vitest, pytest

## Local URLs
- Web: http://localhost:3101
- API: http://localhost:4101
- API Health: http://localhost:4101/health
- Analytics: http://localhost:18000
- Analytics Health: http://localhost:18000/health

## Modules
- Authentication and user sessions
- Course catalog and enrollment
- Topics, lessons and learning progress
- Assessment attempts and grading
- Assignment submissions and rubrics
- Certificates and eligibility
- Instructor course authoring
- Administrator overview and management
- Learning analytics and grading utilities

## Project Structure
- apps/api: Express backend and Prisma schema
- apps/web: Next.js frontend
- services/analytics: FastAPI analytics service
- docs: Architecture and API documentation
- postman: API collection

## Start Services
Run:
docker compose --profile fullstack up -d

## Validation
npm run build --workspace @edusphere/api
npm test --workspace @edusphere/api
npm run lint --workspace web
npm run build --workspace web

Analytics:
cd services/analytics
python -m pytest -q

## Database
Prisma schema: apps/api/prisma/schema.prisma

Do not run destructive database resets on an existing environment.

## Security
Protected routes require authentication and role authorization. Resource ownership, enrollment, lesson sequence, assessment policies, assignment deadlines and certificate eligibility are checked server-side.

Never commit secrets, passwords, tokens or .env files.

## Production Limitations
Local Docker execution does not prove production deployment. DNS, HTTPS, production secrets, backups, restore testing, monitoring and external integrations must be configured and verified separately.
