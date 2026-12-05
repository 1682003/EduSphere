"use client";

/* eslint-disable @typescript-eslint/no-explicit-any -- Legacy API response shapes are being progressively typed. */

import { useCallback, useEffect, useState } from "react";
import { api, unwrap } from "@/lib/api";

type Course = {
  id: string;
  title: string;
  status?: string;
};

async function request(path: string, method = "GET", body?: unknown) {
  const response = await api(`/api/v1${path}`, {
    method,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });

  return unwrap<any>(response);
}
export default function InstructorAuthoringPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseId, setCourseId] = useState("");

  const [tab, setTab] = useState<"assessment" | "assignment">("assessment");

  const [assessmentTitle, setAssessmentTitle] = useState("");
  const [passingScore, setPassingScore] = useState(60);
  const [maxAttempts, setMaxAttempts] = useState(3);
  const [timeLimit, setTimeLimit] = useState(30);

  const [questions, setQuestions] = useState([
    {
      prompt: "",
      options: ["", "", "", ""],
      correctAnswer: "",
      points: 1,
      position: 1
    }
  ]);

  const [assignmentTitle, setAssignmentTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [maxScore, setMaxScore] = useState(100);

  const [criteria, setCriteria] = useState([
    { title: "Understanding", description: "Subject understanding", maxPoints: 50, position: 1 },
    { title: "Presentation", description: "Quality and presentation", maxPoints: 50, position: 2 }
  ]);

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loadCourses = useCallback(async () => {
    setError("");

    try {
      const response = await api("/api/v1/courses/mine");
      const payload: any = unwrap<any>(response);

      const list: Course[] = Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.data)
          ? payload.data
          : Array.isArray(payload?.courses)
            ? payload.courses
            : Array.isArray(payload?.data?.courses)
              ? payload.data.courses
              : [];

      console.log("[EduSphere] Instructor courses loaded:", list);

      setCourses(list);

      setCourseId(current =>
        current && list.some(course => course.id === current)
          ? current
          : list[0]?.id || ""
      );

      if (!list.length) {
        setError("API connected, but no instructor courses were returned. Check browser console.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load courses");
      console.error("[EduSphere] Course loading failed:", e);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCourses();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadCourses]);

  function updateQuestion(index: number, field: string, value: unknown) {
    setQuestions(previous =>
      previous.map((question, i) =>
        i === index ? { ...question, [field]: value } : question
      )
    );
  }

  function updateOption(questionIndex: number, optionIndex: number, value: string) {
    setQuestions(previous =>
      previous.map((question, i) => {
        if (i !== questionIndex) return question;

        const options = [...question.options];
        options[optionIndex] = value;

        return { ...question, options };
      })
    );
  }

  function addQuestion() {
    setQuestions(previous => [
      ...previous,
      {
        prompt: "",
        options: ["", "", "", ""],
        correctAnswer: "",
        points: 1,
        position: previous.length + 1
      }
    ]);
  }

  async function createAssessment() {
    setError("");
    setMessage("");

    if (!courseId) return setError("Select a course first.");
    if (!assessmentTitle.trim()) return setError("Enter assessment title.");

    for (const question of questions) {
      if (!question.prompt.trim()) return setError("Every question needs a prompt.");
      if (question.options.some(option => !option.trim())) {
        return setError("Fill all four options for every question.");
      }
      if (!question.options.includes(question.correctAnswer)) {
        return setError("Select a valid correct answer for every question.");
      }
    }

    setLoading(true);

    try {
      const created = await request(
        `/assessments/courses/${courseId}/assessments`,
        "POST",
        {
          title: assessmentTitle,
          passingScore: Number(passingScore),
          maxAttempts: Number(maxAttempts),
          timeLimitMins: Number(timeLimit),
          questions: questions.map((q, index) => ({
            prompt: q.prompt,
            options: q.options,
            correctAnswer: q.correctAnswer,
            points: Number(q.points),
            position: index + 1
          }))
        }
      );

      const assessment = created.assessment || created.data?.assessment || created;

      if (!assessment.id) {
        throw new Error("Assessment was created but its ID was not returned. Check API response.");
      }

      await request(`/assessments/${assessment.id}/publish`, "PATCH");

      setMessage("Assessment created and published successfully.");
      setAssessmentTitle("");
      setQuestions([{
        prompt: "",
        options: ["", "", "", ""],
        correctAnswer: "",
        points: 1,
        position: 1
      }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Assessment creation failed");
    } finally {
      setLoading(false);
    }
  }

  async function createAssignment() {
    setError("");
    setMessage("");

    if (!courseId) return setError("Select a course first.");
    if (!assignmentTitle.trim()) return setError("Enter assignment title.");
    if (criteria.some(c => !c.title.trim() || Number(c.maxPoints) <= 0)) {
      return setError("Every rubric criterion needs a title and positive marks.");
    }

    const rubricTotal = criteria.reduce((sum, c) => sum + Number(c.maxPoints), 0);

    if (rubricTotal !== Number(maxScore)) {
      return setError(`Rubric total (${rubricTotal}) must equal maximum score (${maxScore}).`);
    }

    setLoading(true);

    try {
      await request(`/assignments/courses/${courseId}`, "POST", {
        title: assignmentTitle,
        description,
        dueAt: dueAt ? new Date(dueAt).toISOString() : null,
        maxScore: Number(maxScore),
        rubricCriteria: criteria.map((c, index) => ({
          title: c.title,
          description: c.description,
          maxPoints: Number(c.maxPoints),
          position: index + 1
        }))
      });

      setMessage("Assignment created successfully.");
      setAssignmentTitle("");
      setDescription("");
      setDueAt("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Assignment creation failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-white md:p-10">
      <div className="mx-auto max-w-5xl">

        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-indigo-400">EDUSPHERE INSTRUCTOR</p>
            <h1 className="mt-2 text-3xl font-bold">Assessment & Assignment Studio</h1>
            <p className="mt-2 text-slate-400">
              Create assessments, publish tests and design assignment rubrics.
            </p>
          </div>

          <a href="/instructor"
            className="rounded-lg border border-slate-700 px-4 py-2 hover:bg-slate-800">
            Back to Studio
          </a>
        </div>

        {error && (
          <div className="mb-5 rounded-lg border border-red-700 bg-red-950 p-4 text-red-200">
            {error}
          </div>
        )}

        {message && (
          <div className="mb-5 rounded-lg border border-green-700 bg-green-950 p-4 text-green-200">
            {message}
          </div>
        )}

        <section className="mb-6 rounded-xl border border-slate-800 bg-slate-900 p-5">
          <label className="mb-2 block font-semibold">Select Course</label>

          <select
            value={courseId}
            onChange={e => setCourseId(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3"
          >
            <option value="">Choose your course</option>
            {courses.map(course => (
              <option key={course.id} value={course.id}>
                {course.title} {course.status ? `(${course.status})` : ""}
              </option>
            ))}
          </select>

          {courses.length === 0 && (
            <p className="mt-3 text-sm text-amber-400">
              No courses found. Create a course in Instructor Studio first.
            </p>
          )}
        </section>

        <div className="mb-6 flex gap-3">
          <button
            onClick={() => setTab("assessment")}
            className={`rounded-lg px-5 py-3 font-semibold ${
              tab === "assessment" ? "bg-indigo-600" : "bg-slate-800"
            }`}
          >
            Create Assessment
          </button>

          <button
            onClick={() => setTab("assignment")}
            className={`rounded-lg px-5 py-3 font-semibold ${
              tab === "assignment" ? "bg-indigo-600" : "bg-slate-800"
            }`}
          >
            Create Assignment
          </button>
        </div>

        {tab === "assessment" && (
          <section className="space-y-6 rounded-xl border border-slate-800 bg-slate-900 p-6">

            <h2 className="text-xl font-bold">Assessment Details</h2>

            <input
              value={assessmentTitle}
              onChange={e => setAssessmentTitle(e.target.value)}
              placeholder="Assessment title"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3"
            />

            <div className="grid gap-4 md:grid-cols-3">
              <label className="text-sm text-slate-300">
                Passing Score (%)
                <input type="number" min="0" max="100"
                  value={passingScore}
                  onChange={e => setPassingScore(Number(e.target.value))}
                  className="mt-2 w-full rounded-lg bg-slate-950 p-3 text-white" />
              </label>

              <label className="text-sm text-slate-300">
                Maximum Attempts
                <input type="number" min="1" max="20"
                  value={maxAttempts}
                  onChange={e => setMaxAttempts(Number(e.target.value))}
                  className="mt-2 w-full rounded-lg bg-slate-950 p-3 text-white" />
              </label>

              <label className="text-sm text-slate-300">
                Time Limit (minutes)
                <input type="number" min="1" max="600"
                  value={timeLimit}
                  onChange={e => setTimeLimit(Number(e.target.value))}
                  className="mt-2 w-full rounded-lg bg-slate-950 p-3 text-white" />
              </label>
            </div>

            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">Questions</h3>
              <button onClick={addQuestion}
                className="rounded-lg bg-slate-700 px-4 py-2">
                + Add Question
              </button>
            </div>

            {questions.map((question, index) => (
              <div key={index} className="space-y-4 rounded-lg border border-slate-700 p-5">

                <h4 className="font-semibold">Question {index + 1}</h4>

                <textarea
                  value={question.prompt}
                  onChange={e => updateQuestion(index, "prompt", e.target.value)}
                  placeholder="Write your question..."
                  className="min-h-24 w-full rounded-lg bg-slate-950 p-3"
                />

                <div className="grid gap-3 md:grid-cols-2">
                  {question.options.map((option, optionIndex) => (
                    <input
                      key={optionIndex}
                      value={option}
                      onChange={e => updateOption(index, optionIndex, e.target.value)}
                      placeholder={`Option ${optionIndex + 1}`}
                      className="rounded-lg bg-slate-950 p-3"
                    />
                  ))}
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  <label className="text-sm text-slate-300">
                    Correct Answer
                    <select
                      value={question.correctAnswer}
                      onChange={e => updateQuestion(index, "correctAnswer", e.target.value)}
                      className="mt-2 w-full rounded-lg bg-slate-950 p-3 text-white"
                    >
                      <option value="">Choose correct option</option>
                      {question.options.filter(Boolean).map((option, i) => (
                        <option key={i} value={option}>{option}</option>
                      ))}
                    </select>
                  </label>

                  <label className="text-sm text-slate-300">
                    Points
                    <input type="number" min="1" max="1000"
                      value={question.points}
                      onChange={e => updateQuestion(index, "points", Number(e.target.value))}
                      className="mt-2 w-full rounded-lg bg-slate-950 p-3 text-white" />
                  </label>
                </div>

                {questions.length > 1 && (
                  <button
                    onClick={() => setQuestions(previous => previous.filter((_, i) => i !== index))}
                    className="text-sm text-red-400"
                  >
                    Remove Question
                  </button>
                )}
              </div>
            ))}

            <button
              disabled={loading || !courseId}
              onClick={createAssessment}
              className="w-full rounded-lg bg-indigo-600 p-4 font-bold disabled:opacity-50"
            >
              {loading ? "Creating..." : "Create & Publish Assessment"}
            </button>
          </section>
        )}

        {tab === "assignment" && (
          <section className="space-y-6 rounded-xl border border-slate-800 bg-slate-900 p-6">

            <h2 className="text-xl font-bold">Assignment Details</h2>

            <input
              value={assignmentTitle}
              onChange={e => setAssignmentTitle(e.target.value)}
              placeholder="Assignment title"
              className="w-full rounded-lg bg-slate-950 p-3"
            />

            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Assignment instructions and requirements..."
              className="min-h-32 w-full rounded-lg bg-slate-950 p-3"
            />

            <div className="grid gap-4 md:grid-cols-2">
              <label className="text-sm text-slate-300">
                Deadline
                <input type="datetime-local"
                  value={dueAt}
                  onChange={e => setDueAt(e.target.value)}
                  className="mt-2 w-full rounded-lg bg-slate-950 p-3 text-white" />
              </label>

              <label className="text-sm text-slate-300">
                Maximum Score
                <input type="number" min="1"
                  value={maxScore}
                  onChange={e => setMaxScore(Number(e.target.value))}
                  className="mt-2 w-full rounded-lg bg-slate-950 p-3 text-white" />
              </label>
            </div>

            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">Grading Rubric</h3>
              <button
                onClick={() => setCriteria(previous => [
                  ...previous,
                  {
                    title: "",
                    description: "",
                    maxPoints: 10,
                    position: previous.length + 1
                  }
                ])}
                className="rounded-lg bg-slate-700 px-4 py-2"
              >
                + Add Criterion
              </button>
            </div>

            {criteria.map((criterion, index) => (
              <div key={index} className="space-y-3 rounded-lg border border-slate-700 p-4">
                <input
                  value={criterion.title}
                  onChange={e => setCriteria(previous => previous.map((c, i) =>
                    i === index ? { ...c, title: e.target.value } : c
                  ))}
                  placeholder="Criterion title"
                  className="w-full rounded-lg bg-slate-950 p-3"
                />

                <input
                  value={criterion.description}
                  onChange={e => setCriteria(previous => previous.map((c, i) =>
                    i === index ? { ...c, description: e.target.value } : c
                  ))}
                  placeholder="What will be evaluated?"
                  className="w-full rounded-lg bg-slate-950 p-3"
                />

                <div className="flex items-center gap-3">
                  <label className="flex-1 text-sm text-slate-300">
                    Maximum Points
                    <input type="number" min="1"
                      value={criterion.maxPoints}
                      onChange={e => setCriteria(previous => previous.map((c, i) =>
                        i === index ? { ...c, maxPoints: Number(e.target.value) } : c
                      ))}
                      className="mt-2 w-full rounded-lg bg-slate-950 p-3 text-white" />
                  </label>

                  {criteria.length > 1 && (
                    <button
                      onClick={() => setCriteria(previous => previous.filter((_, i) => i !== index))}
                      className="mt-5 text-red-400"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            ))}

            <p className="text-sm text-slate-400">
              Rubric total: {criteria.reduce((sum, c) => sum + Number(c.maxPoints || 0), 0)}
              {" / "}Maximum score: {maxScore}
            </p>

            <button
              disabled={loading || !courseId}
              onClick={createAssignment}
              className="w-full rounded-lg bg-indigo-600 p-4 font-bold disabled:opacity-50"
            >
              {loading ? "Creating..." : "Create Assignment"}
            </button>
          </section>
        )}

      </div>
    </main>
  );
}
