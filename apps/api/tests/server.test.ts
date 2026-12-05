import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import app from "../src/server";

let server: Server;
let baseUrl = "";

beforeAll(async () => {
  server = app.listen(0);

  await new Promise<void>((resolve) => {
    server.once("listening", resolve);
  });

  const address = server.address();

  if (!address || typeof address === "string") {
    throw new Error("Could not determine API test server address");
  }

  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});

describe("EduSphere API integration", () => {
  it("returns API metadata", async () => {
    const response = await fetch(`${baseUrl}/api/v1`);
    const body = await response.json() as {
      name: string;
      version: string;
      modules: string[];
    };

    expect(response.status).toBe(200);
    expect(body.name).toBe("EduSphere API");
    expect(body.version).toBe("1.0.0");
    expect(body.modules).toContain("authentication");
    expect(body.modules).toContain("assessments");
  });

  it("returns a healthy database connection", async () => {
    const response = await fetch(`${baseUrl}/health`);
    const body = await response.json() as {
      status: string;
      database: string;
    };

    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.database).toBe("connected");
  });

  it("returns 404 for unknown routes", async () => {
    const response = await fetch(`${baseUrl}/this-route-does-not-exist`);

    expect(response.status).toBe(404);

    const body = await response.json() as { error: string };
    expect(body.error).toBe("Route not found");
  });

  it("includes a request ID header", async () => {
    const response = await fetch(`${baseUrl}/api/v1`);

    expect(response.headers.get("x-request-id")).toBeTruthy();
  });

  it("does not expose the Express technology header", async () => {
    const response = await fetch(`${baseUrl}/api/v1`);

    expect(response.headers.get("x-powered-by")).toBeNull();
  });
});


describe("Protected endpoint authorization", () => {
  const protectedRequests = [
    { method: "GET", path: "/api/v1/auth/me" },
    { method: "GET", path: "/api/v1/courses/mine" },
    { method: "POST", path: "/api/v1/courses" },
    { method: "POST", path: "/api/v1/courses/not-a-real-course-id/enroll" },
    { method: "GET", path: "/api/v1/learning/my-courses" },
    { method: "GET", path: "/api/v1/learning/lessons/not-a-real-lesson-id" },
    { method: "PUT", path: "/api/v1/learning/lessons/not-a-real-lesson-id/progress" },
    { method: "POST", path: "/api/v1/learning/courses/not-a-real-course-id/topics" },
    { method: "POST", path: "/api/v1/learning/topics/not-a-real-topic-id/lessons" },
    { method: "PATCH", path: "/api/v1/learning/courses/not-a-real-course-id/publish" },
    { method: "GET", path: "/api/v1/certificates/my" },
    { method: "GET", path: "/api/v1/admin/overview" },
    { method: "GET", path: "/api/v1/admin/users" },
    { method: "GET", path: "/api/v1/admin/courses" }
  ] as const;

  it.each(protectedRequests)(
    "$method $path rejects requests without an access token",
    async ({ method, path }) => {
      const response = await fetch(`${baseUrl}${path}`, { method });
      expect(response.status).toBe(401);
    }
  );
});

describe("Invalid bearer token authorization", () => {
  const requests = [
    { method: "GET", path: "/api/v1/auth/me" },
    { method: "GET", path: "/api/v1/courses/mine" },
    { method: "POST", path: "/api/v1/courses" },
    { method: "GET", path: "/api/v1/learning/my-courses" },
    { method: "GET", path: "/api/v1/learning/lessons/not-a-real-lesson-id" },
    { method: "PUT", path: "/api/v1/learning/lessons/not-a-real-lesson-id/progress" },
    { method: "POST", path: "/api/v1/learning/courses/not-a-real-course-id/topics" },
    { method: "POST", path: "/api/v1/learning/topics/not-a-real-topic-id/lessons" },
    { method: "PATCH", path: "/api/v1/learning/courses/not-a-real-course-id/publish" },
    { method: "POST", path: "/api/v1/assessments/courses/not-a-real-course-id/assessments" },
    { method: "PATCH", path: "/api/v1/assessments/not-a-real-assessment-id/publish" },
    { method: "GET", path: "/api/v1/assessments/courses/not-a-real-course-id/assessments" },
    { method: "GET", path: "/api/v1/assessments/not-a-real-assessment-id" },
    { method: "POST", path: "/api/v1/assessments/not-a-real-assessment-id/attempts" },
    { method: "POST", path: "/api/v1/assessments/attempts/not-a-real-attempt-id/submit" },
    { method: "GET", path: "/api/v1/assessments/attempts/not-a-real-attempt-id/result" },
    { method: "POST", path: "/api/v1/assignments/courses/not-a-real-course-id" },
    { method: "GET", path: "/api/v1/assignments/courses/not-a-real-course-id" },
    { method: "POST", path: "/api/v1/assignments/not-a-real-assignment-id/submit" },
    { method: "GET", path: "/api/v1/assignments/my-submissions" },
    { method: "PATCH", path: "/api/v1/assignments/submissions/not-a-real-submission-id/grade" },
    { method: "GET", path: "/api/v1/certificates/courses/not-a-real-course-id/eligibility" },
    { method: "POST", path: "/api/v1/certificates/courses/not-a-real-course-id/issue" },
    { method: "GET", path: "/api/v1/certificates/my" },
    { method: "GET", path: "/api/v1/admin/overview" },
    { method: "GET", path: "/api/v1/admin/users" },
    { method: "GET", path: "/api/v1/admin/courses" }
  ] as const;

  it.each(requests)(
    "$method $path rejects an invalid bearer token",
    async ({ method, path }) => {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          Authorization: "Bearer invalid.invalid.invalid",
          "Content-Type": "application/json"
        },
        body: ["POST", "PATCH", "PUT"].includes(method) ? "{}" : undefined
      });

      expect(response.status).toBe(401);
    }
  );
});
