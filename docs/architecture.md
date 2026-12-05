# EduSphere Architecture

## Verified application components

- Web: Next.js App Router, React and TypeScript.
- API: Node.js, Express and TypeScript.
- Analytics: Python FastAPI and Pydantic.
- Database: PostgreSQL accessed through Prisma.
- Local orchestration: Docker Compose.
- Redis: a Redis container is configured. Application-level queue/worker usage is not verified and is not claimed here.

## Request flow

Browser -> Next.js frontend -> Express API -> PostgreSQL

The FastAPI analytics service exposes separate grading and learning-analytics endpoints. Do not assume that the Express API automatically invokes the analytics service unless that integration is separately implemented and tested.

## API domains

- Authentication and refresh-token sessions
- Courses and enrollment
- Topics, lessons and learner progress
- Assessments and attempts
- Assignments, submissions and rubric grading
- Certificates and verification
- Administrator operations

## Local endpoints

| Component | Address |
|---|---|
| Learner frontend | http://localhost:3101 |
| Instructor portal | http://localhost:3101/instructor |
| Admin portal | http://localhost:3101/admin |
| API health | http://localhost:4101/health |
| Analytics health | http://localhost:18000/health |

## Security boundary

The API is the authority for authentication, role authorization, enrollment, assessment rules, grading and certificate eligibility. Client-side checks are not a security boundary.

The Prisma schema at `apps/api/prisma/schema.prisma` is the authoritative database definition.

Related documents:
- `database-relationships.md`
- `integration-and-operations-status.md`