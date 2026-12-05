const { PrismaClient } = require("@prisma/client");

const db = new PrismaClient();
const BASE = "http://127.0.0.1:4100/api/v1";

const EMAIL = process.env.WORKFLOW_INSTRUCTOR_EMAIL;
const PASSWORD = process.env.WORKFLOW_INSTRUCTOR_PASSWORD;

let passed = 0;
let failed = 0;

async function request(method, path, token, body) {
  const headers = { "Content-Type": "application/json" };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });

  return {
    status: response.status,
    body: await response.text()
  };
}

function check(name, actual, expected) {
  if (actual === expected) {
    passed++;
    console.log(`PASS | ${name} | HTTP ${actual}`);
  } else {
    failed++;
    console.log(`FAIL | ${name} | Expected ${expected}, got ${actual}`);
  }
}

async function main() {
  if (!EMAIL || !PASSWORD) {
    throw new Error("Instructor credentials missing");
  }

  console.log("\n========== EDUSPHERE SECURITY TEST ==========\n");

  const instructorLogin = await request("POST", "/auth/login", null, {
    email: EMAIL,
    password: PASSWORD
  });

  check("Instructor authentication", instructorLogin.status, 200);

  if (instructorLogin.status !== 200) {
    throw new Error("Instructor login failed");
  }

  const instructorToken = JSON.parse(instructorLogin.body).accessToken;

  const registration = await request("POST", "/auth/register", null, {
    name: "Security Test Learner",
    email: `security.${Date.now()}@edusphere.local`,
    password: "Security.Test.2026!"
  });

  check("Learner registration", registration.status, 201);

  if (registration.status !== 201) {
    throw new Error("Learner registration failed");
  }

  const learnerToken = JSON.parse(registration.body).accessToken;

  const course = await db.course.findFirst({
    where: {
      instructor: { email: EMAIL }
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true
    }
  });

  if (!course) {
    throw new Error("No instructor-owned course found for security testing");
  }

  console.log(`Testing course: ${course.id}`);

  console.log("\n--- Authentication tests ---");

  const anonymous = await request("GET", "/admin/overview");
  check("Anonymous admin access denied", anonymous.status, 401);

  const invalid = await request(
    "GET",
    "/admin/overview",
    "invalid.token.value"
  );
  check("Invalid token rejected", invalid.status, 401);

  console.log("\n--- Admin role protection ---");

  for (const path of [
    "/admin/overview",
    "/admin/users",
    "/admin/courses"
  ]) {
    const result = await request("GET", path, learnerToken);
    check(`Learner blocked from ${path}`, result.status, 403);
  }

  for (const path of [
    "/admin/overview",
    "/admin/users",
    "/admin/courses"
  ]) {
    const result = await request("GET", path, instructorToken);
    check(`Instructor blocked from ${path}`, result.status, 403);
  }

  console.log("\n--- Instructor-only operations ---");

  const createCourse = await request(
    "POST",
    "/courses",
    learnerToken,
    {}
  );
  check("Learner cannot create course", createCourse.status, 403);

  const createAssessment = await request(
    "POST",
    `/assessments/courses/${course.id}/assessments`,
    learnerToken,
    {}
  );
  check("Learner cannot create assessment", createAssessment.status, 403);

  const createAssignment = await request(
    "POST",
    `/assignments/courses/${course.id}`,
    learnerToken,
    {}
  );
  check("Learner cannot create assignment", createAssignment.status, 403);

  console.log("\n--- Protected learning operations ---");

  const createTopic = await request(
    "POST",
    `/learning/courses/${course.id}/topics`,
    learnerToken,
    {}
  );
  check("Learner cannot create course topic", createTopic.status, 403);

  const publishCourse = await request(
    "PATCH",
    `/learning/courses/${course.id}/publish`,
    learnerToken,
    {}
  );
  check("Learner cannot publish course", publishCourse.status, 403);

  console.log("\n========== SECURITY TEST SUMMARY ==========");
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${failed}`);
  console.log(`Total:  ${passed + failed}`);
  console.log("============================================");

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });