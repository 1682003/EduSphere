"use client";

/* eslint-disable @typescript-eslint/no-explicit-any -- Legacy API response shapes are being progressively typed. */

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  api,
  clearSession,
  getStoredUser,
  getToken,
  saveSession,
  unwrap
} from "../lib/api";

type View = "dashboard" | "catalog" | "my-learning" | "assessments" | "assignments" | "certificates";

function arr(value: any): any[] {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.data)) return value.data;
  if (Array.isArray(value?.items)) return value.items;
  return [];
}

function errorText(error: any) {
  return error?.message || "Something went wrong.";
}

function Button({ children, onClick, disabled = false, secondary = false }: any) {
  return (
    <button
      className={secondary ? "secondary-button" : "primary-button"}
      onClick={onClick}
      disabled={disabled}
      type="button"
    >
      {children}
    </button>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty-state">
      <div className="empty-icon">◇</div>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}

function AuthScreen({ onLogin }: { onLogin: () => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);

    try {
      const result: any = await api(
        mode === "login" ? "/api/v1/auth/login" : "/api/v1/auth/register",
        {
          method: "POST",
          body: JSON.stringify(
            mode === "login" ? { email, password } : { name, email, password }
          )
        }
      );

      if (!result.accessToken || !result.user) {
        throw new Error("The API returned an unexpected authentication response.");
      }

      saveSession(result.accessToken, result.user);
      onLogin();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-layout">
      <section className="auth-brand">
        <div className="brand-mark">E</div>
        <h1>EduSphere</h1>
        <p>Your learning journey, organized in one place.</p>
        <div className="brand-points">
          <span>✓ Structured courses and lessons</span>
          <span>✓ Assessments and assignment feedback</span>
          <span>✓ Track progress and earn certificates</span>
        </div>
      </section>

      <section className="auth-panel">
        <form className="auth-card" onSubmit={submit}>
          <span className="eyebrow">WELCOME TO EDUSPHERE</span>
          <h2>{mode === "login" ? "Sign in to your account" : "Create your learner account"}</h2>
          <p className="muted">Access your courses and learning progress.</p>

          {mode === "register" && (
            <label>
              Full name
              <input required minLength={2} value={name} onChange={e => setName(e.target.value)} />
            </label>
          )}

          <label>
            Email address
            <input required type="email" value={email} onChange={e => setEmail(e.target.value)} />
          </label>

          <label>
            Password
            <input required type="password" minLength={8} value={password} onChange={e => setPassword(e.target.value)} />
          </label>

          {error && <div className="error-box">{error}</div>}

          <button className="primary-button full-button" disabled={busy}>
            {busy ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}
          </button>

          <p className="muted">
            {mode === "login" ? "New to EduSphere?" : "Already registered?"}{" "}
            <button type="button" className="text-button" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}>
              {mode === "login" ? "Create account" : "Sign in"}
            </button>
          </p>
          <p className="security-note">Authentication is handled by the EduSphere API.</p>
        </form>
      </section>
    </main>
  );
}

function CourseCard({ course, enrolled, onOpen, onEnrolled }: any) {
  const [error, setError] = useState("");

  const enroll = useMutation({
    mutationFn: () => api(`/api/v1/courses/${course.id}/enroll`, { method: "POST" }),
    onSuccess: () => onEnrolled()
  });

  return (
    <article className="course-card">
      <div className="course-cover">
        <span>EDUSPHERE</span>
        <strong>{(course.title || "C").slice(0, 1).toUpperCase()}</strong>
      </div>
      <div className="course-card-body">
        <span className="status-pill">
          {String(course.enrollmentStatus || course.status || "PUBLISHED").replaceAll("_", " ")}
        </span>
        <h3>{course.title}</h3>
        <p className="muted course-description">{course.description || "Explore this learning course."}</p>
        <div className="course-card-actions">
          {enrolled ? (
            <Button secondary onClick={onOpen}>Open course</Button>
          ) : (
            <Button onClick={() => { setError(""); enroll.mutate(); }} disabled={enroll.isPending}>
              {enroll.isPending ? "Enrolling..." : "Enroll now"}
            </Button>
          )}
        </div>
        {error && <p className="error-box">{error}</p>}
        {enroll.isError && <p className="error-box">{errorText(enroll.error)}</p>}
      </div>
    </article>
  );
}

function CourseWorkspace({ courseId, onBack }: { courseId: string; onBack: () => void }) {
  const queryClient = useQueryClient();
  const [lessonId, setLessonId] = useState("");

  const courseQuery = useQuery({
    queryKey: ["course-detail", courseId],
    queryFn: async () => unwrap(await api(`/api/v1/courses/${courseId}`))
  });

  const lessonQuery = useQuery({
    queryKey: ["lesson", lessonId],
    queryFn: async () => unwrap(await api(`/api/v1/learning/lessons/${lessonId}`)),
    enabled: !!lessonId
  });

  const progress = useMutation({
    mutationFn: (status: string) => api(`/api/v1/learning/lessons/${lessonId}/progress`, {
      method: "PUT",
      body: JSON.stringify({ status })
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["my-courses"] });
      queryClient.invalidateQueries({ queryKey: ["lesson", lessonId] });
    }
  });

  const course = courseQuery.data?.course;

  if (courseQuery.isLoading) return <section className="content-card">Loading course...</section>;
  if (courseQuery.isError) return <section className="content-card"><div className="error-box">{errorText(courseQuery.error)}</div><Button secondary onClick={onBack}>Back</Button></section>;
  if (!course) return <Empty title="Course unavailable" text="This course could not be loaded." />;

  const topics = course.topics || [];
  const lessons = topics.flatMap((topic: any) => topic.lessons || []);

  return (
    <section className="content-card">
      <button className="text-button" onClick={onBack}>← Back to courses</button>
      <div className="section-heading">
        <div>
          <span className="eyebrow">COURSE CONTENT</span>
          <h2>{course.title}</h2>
          <p className="muted">{course.description}</p>
          <p className="muted">Instructor: {course.instructor?.name || "EduSphere instructor"}</p>
        </div>
        <span className="status-pill">{lessons.length} lessons</span>
      </div>

      <div className="learning-layout">
        <div className="lesson-list">
          <h3>Course curriculum</h3>
          {topics.map((topic: any) => (
            <div className="topic-block" key={topic.id}>
              <h4>{topic.position}. {topic.title}</h4>
              {(topic.lessons || []).map((lesson: any) => (
                <button
                  key={lesson.id}
                  className={lessonId === lesson.id ? "lesson-item selected" : "lesson-item"}
                  onClick={() => setLessonId(lesson.id)}
                >
                  <span>▶</span> {lesson.title}
                </button>
              ))}
            </div>
          ))}
          {!topics.length && <p className="muted">No published lessons are available yet.</p>}
        </div>

        <div className="lesson-viewer">
          {!lessonId ? (
            <Empty title="Select a lesson" text="Choose a lesson from the course curriculum to start learning." />
          ) : lessonQuery.isLoading ? (
            <p>Loading lesson...</p>
          ) : lessonQuery.isError ? (
            <div className="error-box">{errorText(lessonQuery.error)}</div>
          ) : (
            <>
              <span className="eyebrow">{lessonQuery.data?.lesson?.course?.title}</span>
              <h2>{lessonQuery.data?.lesson?.title}</h2>
              <p className="muted">{lessonQuery.data?.lesson?.topic?.title}</p>
              {lessonQuery.data?.lesson?.videoUrl && (
                <div className="video-container">
                  <video controls src={lessonQuery.data.lesson.videoUrl} />
                </div>
              )}
              <div className="lesson-content">
                {lessonQuery.data?.lesson?.content || "No written content was provided for this lesson."}
              </div>
              <div className="action-row">
                <Button secondary onClick={() => progress.mutate("IN_PROGRESS")} disabled={progress.isPending}>
                  Mark in progress
                </Button>
                <Button onClick={() => progress.mutate("COMPLETED")} disabled={progress.isPending}>
                  Mark completed
                </Button>
              </div>
              {progress.isError && <div className="error-box">{errorText(progress.error)}</div>}
              {progress.isSuccess && <p className="success-box">Learning progress saved.</p>}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function AssessmentCourse({ course }: { course: any }) {
  const [selected, setSelected] = useState<any>(null);

  const query = useQuery({
    queryKey: ["assessments", course.id],
    queryFn: async () => unwrap(await api(`/api/v1/assessments/courses/${course.id}/assessments`))
  });

  return (
    <div className="module-course">
      <h3>{course.title}</h3>
      {query.isLoading && <p className="muted">Loading assessments...</p>}
      {query.isError && <div className="error-box">{errorText(query.error)}</div>}
      {arr(query.data).map((assessment: any) => (
        <div className="module-row" key={assessment.id}>
          <div>
            <strong>{assessment.title}</strong>
            <p className="muted">
              {assessment._count?.questions ?? "—"} questions · Pass: {assessment.passingScore}% · Maximum attempts: {assessment.maxAttempts}
            </p>
          </div>
          <Button secondary onClick={() => setSelected(assessment)}>Open assessment</Button>
        </div>
      ))}
      {!query.isLoading && !query.isError && !arr(query.data).length && <p className="muted">No published assessments.</p>}
      {selected && <AssessmentRunner assessment={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

function AssessmentRunner({ assessment, onClose }: any) {
  const queryClient = useQueryClient();
  const [attemptId, setAttemptId] = useState("");
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [result, setResult] = useState<any>(null);

  const detailQuery = useQuery({
    queryKey: ["assessment-detail", assessment.id],
    queryFn: async () => unwrap(await api(`/api/v1/assessments/${assessment.id}`))
  });

  const start = useMutation({
    mutationFn: async () => unwrap(await api(`/api/v1/assessments/${assessment.id}/attempts`, { method: "POST" })),
    onSuccess: (data: any) => {
      setAttemptId(data.attempt?.id || "");
      setAnswers({});
      setResult(null);
    }
  });

  const submit = useMutation({
    mutationFn: async () => {
      const questions = detailQuery.data?.assessment?.questions || [];
      return api(`/api/v1/assessments/attempts/${attemptId}/submit`, {
        method: "POST",
        body: JSON.stringify({
          answers: questions.map((q: any) => ({
            questionId: q.id,
            answer: answers[q.id] ?? ""
          }))
        })
      });
    },
    onSuccess: (data: any) => {
      setResult(data.result);
      queryClient.invalidateQueries({ queryKey: ["certificates"] });
    }
  });

  const questions = detailQuery.data?.assessment?.questions || [];

  return (
    <div className="module-detail">
      <div className="section-heading">
        <h3>{assessment.title}</h3>
        <button className="text-button" onClick={onClose}>Close</button>
      </div>

      {detailQuery.isLoading && <p>Loading questions...</p>}
      {detailQuery.isError && <div className="error-box">{errorText(detailQuery.error)}</div>}

      {!attemptId && !result && (
        <div>
          <p className="muted">{questions.length || assessment._count?.questions} questions · Passing score {assessment.passingScore}%</p>
          <Button onClick={() => start.mutate()} disabled={start.isPending}>
            {start.isPending ? "Starting..." : "Start attempt"}
          </Button>
          {start.isError && <div className="error-box">{errorText(start.error)}</div>}
        </div>
      )}

      {attemptId && !result && questions.map((q: any, index: number) => (
        <div className="question-card" key={q.id}>
          <strong>{index + 1}. {q.prompt}</strong>
          <p className="muted">{q.points} points</p>
          <div className="answer-options">
            {(q.options || []).map((option: string) => (
              <label key={option}>
                <input
                  type="radio"
                  name={q.id}
                  checked={answers[q.id] === option}
                  onChange={() => setAnswers(old => ({ ...old, [q.id]: option }))}
                />
                {option}
              </label>
            ))}
          </div>
        </div>
      ))}

      {attemptId && !result && (
        <>
          <p className="muted">Unanswered questions will be graded as incorrect. The server enforces the attempt time limit.</p>
          <Button onClick={() => submit.mutate()} disabled={submit.isPending}>
            {submit.isPending ? "Submitting..." : "Submit assessment"}
          </Button>
          {submit.isError && <div className="error-box">{errorText(submit.error)}</div>}
        </>
      )}

      {result && (
        <div className="result-card">
          <h3>Assessment result</h3>
          <div className="result-score">{result.score}%</div>
          <span className={result.passed ? "success-pill" : "status-pill"}>
            {result.passed ? "PASSED" : "NOT PASSED"}
          </span>
          <p>{result.answeredQuestions} of {result.totalQuestions} questions answered.</p>
          <p className="muted">Required passing score: {result.passingScore}%</p>
          <Button secondary onClick={onClose}>Close result</Button>
        </div>
      )}
    </div>
  );
}

function AssignmentsCourse({ course, submissions }: any) {
  const queryClient = useQueryClient();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const query = useQuery({
    queryKey: ["assignments", course.id],
    queryFn: async () => unwrap(await api(`/api/v1/assignments/courses/${course.id}`))
  });

  const submit = useMutation({
    mutationFn: ({ id, content }: any) => api(`/api/v1/assignments/${id}/submit`, {
      method: "POST",
      body: JSON.stringify({ content })
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["my-submissions"] });
      queryClient.invalidateQueries({ queryKey: ["assignments", course.id] });
    }
  });

  return (
    <div className="module-course">
      <h3>{course.title}</h3>
      {query.isLoading && <p>Loading assignments...</p>}
      {query.isError && <div className="error-box">{errorText(query.error)}</div>}
      {arr(query.data).map((assignment: any) => {
        const existing = submissions.find((s: any) => s.assignmentId === assignment.id);
        return (
          <div className="assignment-card" key={assignment.id}>
            <div className="section-heading">
              <div>
                <strong>{assignment.title}</strong>
                <p className="muted">{assignment.description}</p>
                <p className="muted">Maximum score: {assignment.maxScore}</p>
                <p className="muted">Due: {assignment.dueAt ? new Date(assignment.dueAt).toLocaleString() : "No deadline"}</p>
              </div>
              <span className="status-pill">{existing?.status || "NOT SUBMITTED"}</span>
            </div>

            {assignment.rubricCriteria?.length > 0 && (
              <div className="rubric-list">
                <strong>Grading rubric</strong>
                {assignment.rubricCriteria.map((r: any) => (
                  <p key={r.id}>{r.title} — {r.maxPoints} points</p>
                ))}
              </div>
            )}

            {existing ? (
              <div className="submission-result">
                <p><strong>Submission status:</strong> {existing.status}</p>
                {existing.score !== null && existing.score !== undefined && <p><strong>Score:</strong> {existing.score}</p>}
                {existing.feedback && <p><strong>Instructor feedback:</strong> {existing.feedback}</p>}
              </div>
            ) : (
              <>
                <textarea
                  className="module-textarea"
                  placeholder="Write your assignment submission here..."
                  value={drafts[assignment.id] || ""}
                  onChange={e => setDrafts(old => ({ ...old, [assignment.id]: e.target.value }))}
                />
                <Button
                  onClick={() => submit.mutate({ id: assignment.id, content: drafts[assignment.id] })}
                  disabled={submit.isPending || !(drafts[assignment.id] || "").trim()}
                >
                  {submit.isPending ? "Submitting..." : "Submit assignment"}
                </Button>
              </>
            )}
          </div>
        );
      })}
      {!query.isLoading && !query.isError && !arr(query.data).length && <p className="muted">No assignments for this course.</p>}
      {submit.isError && <div className="error-box">{errorText(submit.error)}</div>}
      {submit.isSuccess && <p className="success-box">Assignment submitted successfully.</p>}
    </div>
  );
}

function CertificateCourse({ course }: { course: any }) {
  const queryClient = useQueryClient();
  const eligibility = useQuery({
    queryKey: ["certificate-eligibility", course.id],
    queryFn: () => api(`/api/v1/certificates/courses/${course.id}/eligibility`)
  });

  const issue = useMutation({
    mutationFn: () => api(`/api/v1/certificates/courses/${course.id}/issue`, { method: "POST" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["certificates"] });
      queryClient.invalidateQueries({ queryKey: ["certificate-eligibility", course.id] });
    }
  });

  return (
    <div className="module-row">
      <div>
        <strong>{course.title}</strong>
        {eligibility.isLoading && <p className="muted">Checking eligibility...</p>}
        {eligibility.data && (
          <p className="muted">
            {eligibility.data.eligible
              ? "You have completed the course requirements."
              : eligibility.data.reason}
          </p>
        )}
        {eligibility.isError && <p className="error-text">{errorText(eligibility.error)}</p>}
      </div>
      <Button
        onClick={() => issue.mutate()}
        disabled={!eligibility.data?.eligible || issue.isPending}
      >
        {issue.isPending ? "Issuing..." : "Get certificate"}
      </Button>
      {issue.isError && <div className="error-box">{errorText(issue.error)}</div>}
    </div>
  );
}

function AppShell() {
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>("dashboard");
  const [user, setUser] = useState<any>(null);
  const [ready, setReady] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedCourse, setSelectedCourse] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setUser(getStoredUser());
      setReady(true);
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  const catalogQuery = useQuery({
    queryKey: ["catalog"],
    queryFn: async () => unwrap(await api("/api/v1/courses")),
    enabled: ready && !!getToken()
  });

  const myCoursesQuery = useQuery({
    queryKey: ["my-courses"],
    queryFn: async () => unwrap(await api("/api/v1/learning/my-courses")),
    enabled: ready && !!getToken()
  });

  const certificatesQuery = useQuery({
    queryKey: ["certificates"],
    queryFn: async () => unwrap(await api("/api/v1/certificates/my")),
    enabled: ready && !!getToken()
  });

  const submissionsQuery = useQuery({
    queryKey: ["my-submissions"],
    queryFn: async () => unwrap(await api("/api/v1/assignments/my-submissions")),
    enabled: ready && !!getToken()
  });

  const courses = arr(catalogQuery.data);
  const myCourses = arr(myCoursesQuery.data).map((enrollment: any) => ({
    ...(enrollment.course || enrollment),
    enrollmentId: enrollment.id,
    enrollmentStatus: enrollment.status || "ACTIVE"
  }));

  const certificates = arr(certificatesQuery.data);
  const submissions = arr(submissionsQuery.data);

  const filteredCourses = useMemo(() => {
    const term = search.toLowerCase().trim();
    return term
      ? courses.filter(c => `${c.title || ""} ${c.description || ""}`.toLowerCase().includes(term))
      : courses;
  }, [courses, search]);

  const role = String(user?.role || "LEARNER").toUpperCase();
  const displayName = user?.name || user?.fullName || user?.email?.split("@")[0] || "Learner";

  function logout() {
    clearSession();
    queryClient.clear();
    setUser(null);
    setSelectedCourse("");
    setView("dashboard");
  }

  function refresh() {
    queryClient.invalidateQueries();
  }

  if (!ready) return <div className="loading-screen">Loading EduSphere...</div>;
  if (!getToken()) return <AuthScreen onLogin={() => { setUser(getStoredUser()); refresh(); }} />;

  const navItems: { id: View; label: string; icon: string }[] = [
    { id: "dashboard", label: "Overview", icon: "▦" },
    { id: "catalog", label: "Course catalog", icon: "▤" },
    { id: "my-learning", label: "My learning", icon: "◷" },
    { id: "assessments", label: "Assessments", icon: "✓" },
    { id: "assignments", label: "Assignments", icon: "▧" },
    { id: "certificates", label: "Certificates", icon: "♧" }
  ];

  const titles: Record<View, string> = {
    dashboard: "Learning overview",
    catalog: "Explore courses",
    "my-learning": "My learning",
    assessments: "Assessments",
    assignments: "Assignments",
    certificates: "My certificates"
  };

  if (selectedCourse) {
    return (
      <div className="app-layout">
        <aside className="sidebar">
          <div className="sidebar-brand"><div className="brand-mark small-mark">E</div><span>EduSphere</span></div>
          <button className="nav-item" onClick={() => setSelectedCourse("")}>← Back to workspace</button>
          <div className="sidebar-bottom">
            <div className="user-mini"><div className="avatar">{displayName.slice(0, 1).toUpperCase()}</div><div className="user-mini-info"><strong>{displayName}</strong><span>{role}</span></div></div>
            <button className="logout-button" onClick={logout}>↪ Sign out</button>
          </div>
        </aside>
        <main className="main-area">
          <header className="topbar"><div className="breadcrumb">EduSphere / Course learning</div><span className="connection-status"><i /> API connected</span></header>
          <div className="page-content">
            <CourseWorkspace courseId={selectedCourse} onBack={() => { setSelectedCourse(""); refresh(); }} />
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="sidebar-brand"><div className="brand-mark small-mark">E</div><span>EduSphere</span></div>
        <div className="sidebar-section-label">LEARNING WORKSPACE</div>
        <nav className="sidebar-nav">
          {navItems.map(item => (
            <button key={item.id} className={view === item.id ? "nav-item active" : "nav-item"} onClick={() => setView(item.id)}>
              <span className="nav-icon">{item.icon}</span>{item.label}
            </button>
          ))}
        </nav>
        {(role === "INSTRUCTOR" || role === "COURSE_AUTHOR" || role === "ADMIN") && (
          <>
            <div className="sidebar-section-label">ACCOUNT ROLE</div>
            <div className="role-note">
              <strong>{role.replace("_", " ")}</strong>
              <span>Authoring workspace available.</span>
              <a href="/instructor" className="text-button">Open Instructor Studio →</a>
            </div>
          </>
        )}
        <div className="sidebar-bottom">
          <div className="user-mini"><div className="avatar">{displayName.slice(0, 1).toUpperCase()}</div><div className="user-mini-info"><strong>{displayName}</strong><span>{role.replace("_", " ")}</span></div></div>
          <button className="logout-button" onClick={logout}>↪ Sign out</button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb">EduSphere <span>/</span> {titles[view]}</div>
          <div className="topbar-right"><span className="connection-status"><i /> API connected</span><div className="avatar">{displayName.slice(0, 1).toUpperCase()}</div></div>
        </header>

        <div className="page-content">
          <div className="welcome-row">
            <div>
              <span className="eyebrow">YOUR LEARNING SPACE</span>
              <h1>{view === "dashboard" ? `Welcome back, ${displayName}` : titles[view]}</h1>
              <p className="muted">Your learning activity, courses and achievements.</p>
            </div>
            <Button secondary onClick={refresh}>↻ Refresh data</Button>
          </div>

          {view === "dashboard" && (
            <>
              <section className="stats-grid">
                <Stat label="Available courses" value={courses.length} icon="▤" />
                <Stat label="My enrollments" value={myCourses.length} icon="◷" />
                <Stat label="Completed courses" value={myCourses.filter(c => c.enrollmentStatus === "COMPLETED").length} icon="✓" />
                <Stat label="Certificates earned" value={certificates.length} icon="♧" />
              </section>
              <section className="content-card">
                <div className="section-heading"><div><h2>Continue learning</h2><p className="muted">Your enrolled courses</p></div><button className="text-button" onClick={() => setView("my-learning")}>View all →</button></div>
                {myCourses.length ? <div className="course-grid">{myCourses.slice(0, 3).map(course => <CourseCard key={course.id} course={course} enrolled onOpen={() => setSelectedCourse(course.id)} onEnrolled={refresh} />)}</div> : <Empty title="No enrolled courses yet" text="Explore the catalog and enroll in your first course." />}
              </section>
              <section className="content-card">
                <div className="section-heading"><div><h2>Discover courses</h2><p className="muted">Explore available learning paths</p></div><button className="text-button" onClick={() => setView("catalog")}>Browse catalog →</button></div>
                {courses.length ? <div className="course-grid">{courses.slice(0, 3).map(course => <CourseCard key={course.id} course={course} enrolled={myCourses.some(c => c.id === course.id)} onOpen={() => setSelectedCourse(course.id)} onEnrolled={refresh} />)}</div> : <Empty title="No published courses" text="Published courses will appear here." />}
              </section>
            </>
          )}

          {view === "catalog" && (
            <section className="content-card">
              <div className="catalog-toolbar">
                <div><h2>Course catalog</h2><p className="muted">Find a course and enroll.</p></div>
                <input className="search-input" placeholder="Search courses..." value={search} onChange={e => setSearch(e.target.value)} />
              </div>
              <div className="course-grid">
                {filteredCourses.map(course => (
                  <CourseCard key={course.id} course={course} enrolled={myCourses.some(c => c.id === course.id)} onOpen={() => setSelectedCourse(course.id)} onEnrolled={refresh} />
                ))}
              </div>
              {!filteredCourses.length && <Empty title="No matching courses" text="Try another search term." />}
              {catalogQuery.isError && <div className="error-box">{errorText(catalogQuery.error)}</div>}
            </section>
          )}

          {view === "my-learning" && (
            <section className="content-card">
              <h2>My enrolled courses</h2>
              <p className="muted">Open a course to access its lessons and learning materials.</p>
              <div className="course-grid">
                {myCourses.map(course => <CourseCard key={course.id} course={course} enrolled onOpen={() => setSelectedCourse(course.id)} onEnrolled={refresh} />)}
              </div>
              {!myCourses.length && <Empty title="Nothing here yet" text="Enroll in a published course to begin learning." />}
              {myCoursesQuery.isError && <div className="error-box">{errorText(myCoursesQuery.error)}</div>}
            </section>
          )}

          {view === "assessments" && (
            <section className="content-card">
              <h2>Course assessments</h2>
              <p className="muted">Start an attempt, answer questions and submit for automatic grading.</p>
              {myCourses.map(course => <AssessmentCourse key={course.id} course={course} />)}
              {!myCourses.length && <Empty title="No enrolled courses" text="Enroll in a course to access its assessments." />}
            </section>
          )}

          {view === "assignments" && (
            <section className="content-card">
              <h2>Assignments</h2>
              <p className="muted">Submit your work and review grades and instructor feedback.</p>
              {myCourses.map(course => <AssignmentsCourse key={course.id} course={course} submissions={submissions} />)}
              {!myCourses.length && <Empty title="No enrolled courses" text="Enroll in a course to access assignments." />}
              <section className="submission-history">
                <h3>Submission history</h3>
                {submissions.map((s: any) => (
                  <div className="module-row" key={s.id}>
                    <div><strong>{s.assignment?.title}</strong><p className="muted">{s.assignment?.course?.title} · {new Date(s.submittedAt).toLocaleString()}</p></div>
                    <span className="status-pill">{s.status} {s.score !== null ? `· ${s.score}` : ""}</span>
                  </div>
                ))}
                {!submissions.length && <p className="muted">No assignment submissions yet.</p>}
              </section>
            </section>
          )}

          {view === "certificates" && (
            <section className="content-card">
              <h2>My certificates</h2>
              <p className="muted">Check course completion requirements and issue eligible certificates.</p>
              <div className="certificate-list">
                {certificates.map((certificate: any) => (
                  <div className="certificate-card" key={certificate.id}>
                    <div className="certificate-icon">✧</div>
                    <div><strong>{certificate.course?.title || "Completed course"}</strong><p className="muted">Issued {new Date(certificate.issuedAt).toLocaleDateString()}</p><p className="certificate-code">{certificate.certificateCode}</p><a href={`/verify/${encodeURIComponent(certificate.certificateCode)}`} target="_blank" rel="noreferrer">Verification page</a></div>
                  </div>
                ))}
              </div>
              <h3 className="subheading">Course eligibility</h3>
              {myCourses.map(course => <CertificateCourse key={course.id} course={course} />)}
              {!myCourses.length && <Empty title="No enrolled courses" text="Enroll in a course to track certificate eligibility." />}
              {certificatesQuery.isError && <div className="error-box">{errorText(certificatesQuery.error)}</div>}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}

function Stat({ label, value, icon }: any) {
  return <div className="stat-card"><div className="stat-icon">{icon}</div><div className="stat-value">{value}</div><div className="stat-label">{label}</div></div>;
}

export default function Home() {
  return <AppShell />;
}
