const BASE = "http://127.0.0.1:4100/api/v1";
const suffix = Date.now().toString();

let passed = 0;
let failed = 0;

function report(name, ok, details = "") {
  if (ok) passed++;
  else failed++;

  console.log(
    `${ok ? "PASS" : "FAIL"} | ${name}` +
    (details ? ` | ${details}` : "")
  );
}

async function request(path, options = {}) {
  const response = await fetch(BASE + path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.token
        ? { Authorization: `Bearer ${options.token}` }
        : {}),
      ...options.headers
    }
  });

  const text = await response.text();
  let data = {};

  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!response.ok) {
    throw new Error(
      `${options.method || "GET"} ${path} returned ${response.status}: ` +
      JSON.stringify(data)
    );
  }

  return data;
}

async function run() {
  console.log("\n========== EDUSPHERE WORKFLOW TEST ==========\n");

  // Instructor login
  const instructorLogin = await request("/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email: process.env.WORKFLOW_INSTRUCTOR_EMAIL,
      password: process.env.WORKFLOW_INSTRUCTOR_PASSWORD
    })
  });

  const instructorToken =
    instructorLogin.accessToken ||
    instructorLogin.tokens?.accessToken;

  if (!instructorToken) {
    throw new Error("Instructor login response has no access token.");
  }

  report("Instructor authentication", true);

  // Register learner
  const learnerEmail = `workflow.${suffix}@edusphere.local`;
  const learnerPassword = `EduTest@${suffix}Aa`;

  await request("/auth/register", {
    method: "POST",
    body: JSON.stringify({
      name: "Workflow Test Learner",
      email: learnerEmail,
      password: learnerPassword
    })
  });

  const learnerLogin = await request("/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email: learnerEmail,
      password: learnerPassword
    })
  });

  const learnerToken =
    learnerLogin.accessToken ||
    learnerLogin.tokens?.accessToken;

  if (!learnerToken) {
    throw new Error("Learner login response has no access token.");
  }

  report("Learner registration and authentication", true);

  // Create course
  const courseData = await request("/courses", {
    method: "POST",
    token: instructorToken,
    body: JSON.stringify({
      title: "Workflow Testing Course " + suffix,
      slug: "workflow-course-" + suffix,
      description: "Automated EduSphere workflow validation."
    })
  });

  const course = courseData.course;

  if (!course?.id) throw new Error("Course ID missing.");

  report("Instructor creates course", true);

  // Create topic
  const topicData = await request(
    `/learning/courses/${course.id}/topics`,
    {
      method: "POST",
      token: instructorToken,
      body: JSON.stringify({
        title: "Introduction",
        description: "Test topic",
        position: 1
      })
    }
  );

  const topic = topicData.topic;

  report("Instructor creates topic", !!topic?.id);

  // Create lesson
  const lessonData = await request(
    `/learning/topics/${topic.id}/lessons`,
    {
      method: "POST",
      token: instructorToken,
      body: JSON.stringify({
        title: "First Lesson",
        content: "This lesson validates the LMS workflow.",
        position: 1
      })
    }
  );

  const lesson = lessonData.lesson;

  report("Instructor creates lesson", !!lesson?.id);

  // Publish course
  await request(`/learning/courses/${course.id}/publish`, {
    method: "PATCH",
    token: instructorToken
  });

  report("Course publication", true);

  // Enroll learner
  await request(`/courses/${course.id}/enroll`, {
    method: "POST",
    token: learnerToken
  });

  report("Learner enrollment", true);

  // Access lesson
  const lessonAccess = await request(
    `/learning/lessons/${lesson.id}`,
    { token: learnerToken }
  );

  report("Enrolled learner accesses lesson", !!lessonAccess.lesson);

  // Complete lesson
  await request(`/learning/lessons/${lesson.id}/progress`, {
    method: "PUT",
    token: learnerToken,
    body: JSON.stringify({ status: "COMPLETED" })
  });

  report("Lesson completion tracking", true);

  // Create assessment
  const assessmentData = await request(
    `/assessments/courses/${course.id}/assessments`,
    {
      method: "POST",
      token: instructorToken,
      body: JSON.stringify({
        title: "Workflow MCQ Test",
        passingScore: 60,
        maxAttempts: 3,
        questions: [
          {
            prompt: "Which option is correct?",
            options: ["A", "B"],
            correctAnswer: "A",
            points: 10,
            position: 1
          }
        ]
      })
    }
  );

  const assessment = assessmentData.assessment;

  if (!assessment?.id || !assessment.questions?.[0]?.id) {
    throw new Error("Assessment or question ID missing.");
  }

  report("Assessment creation", true);

  // Publish assessment
  await request(`/assessments/${assessment.id}/publish`, {
    method: "PATCH",
    token: instructorToken
  });

  report("Assessment publication", true);

  // Start attempt
  const attemptData = await request(
    `/assessments/${assessment.id}/attempts`,
    {
      method: "POST",
      token: learnerToken
    }
  );

  const attempt = attemptData.attempt;

  if (!attempt?.id) throw new Error("Attempt ID missing.");

  report("Learner starts assessment", true);

  // Submit answer
  const resultData = await request(
    `/assessments/attempts/${attempt.id}/submit`,
    {
      method: "POST",
      token: learnerToken,
      body: JSON.stringify({
        answers: [{
          questionId: assessment.questions[0].id,
          answer: "A"
        }]
      })
    }
  );

  const result = resultData.result;

  report(
    "Automatic MCQ grading",
    result?.passed === true,
    `Score: ${result?.score}`
  );

  // Create assignment
  const assignmentData = await request(
    `/assignments/courses/${course.id}`,
    {
      method: "POST",
      token: instructorToken,
      body: JSON.stringify({
        title: "Workflow Assignment",
        description: "Submit a short explanation.",
        maxScore: 100,
        rubricCriteria: [{
          title: "Accuracy",
          description: "Correctness of submission",
          maxPoints: 10,
          position: 1
        }]
      })
    }
  );

  const assignment = assignmentData.assignment;

  if (!assignment?.id) throw new Error("Assignment ID missing.");

  report("Instructor creates assignment", true);

  // Submit assignment
  const submissionData = await request(
    `/assignments/${assignment.id}/submit`,
    {
      method: "POST",
      token: learnerToken,
      body: JSON.stringify({
        content: "This is an automated test submission."
      })
    }
  );

  const submission = submissionData.submission;

  if (!submission?.id) throw new Error("Submission ID missing.");

  report("Learner submits assignment", true);

  // Grade assignment
  const criterion = assignment.rubricCriteria?.[0];

  await request(`/assignments/submissions/${submission.id}/grade`, {
    method: "PATCH",
    token: instructorToken,
    body: JSON.stringify({
      feedback: "Good test submission.",
      criterionScores: [{
        criterionId: criterion.id,
        score: 10,
        feedback: "Correct."
      }]
    })
  });

  report("Instructor rubric grading", true);

  // Certificate eligibility
  const eligibility = await request(
    `/certificates/courses/${course.id}/eligibility`,
    { token: learnerToken }
  );

  report(
    "Certificate eligibility",
    eligibility.eligible === true,
    eligibility.reason || "All requirements satisfied"
  );

  // Certificate issuance
  if (eligibility.eligible) {
    const certificateData = await request(
      `/certificates/courses/${course.id}/issue`,
      {
        method: "POST",
        token: learnerToken
      }
    );

    const certificate = certificateData.certificate;

    report(
      "Certificate issuance",
      !!certificate?.certificateCode
    );

    if (certificate?.certificateCode) {
      const verification = await request(
        `/certificates/verify/${certificate.certificateCode}`
      );

      report(
        "Public certificate verification",
        verification.valid === true
      );
    }
  } else {
    report("Certificate issuance", false, "Eligibility requirements not met");
  }

  // Summary
  console.log("\n========== TEST SUMMARY ==========");
  console.log("Passed:", passed);
  console.log("Failed:", failed);
  console.log("Total:", passed + failed);
  console.log("Learner:", learnerEmail);
  console.log("Course:", course.id);
  console.log("==================================\n");

  if (failed > 0) process.exitCode = 1;
}

run().catch(error => {
  console.error("\nWORKFLOW TEST STOPPED:");
  console.error(error.message);
  console.log("\nSome earlier operations may already have created test records.");
  process.exitCode = 1;
});
