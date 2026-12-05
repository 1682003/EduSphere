"use client";

/* eslint-disable @typescript-eslint/no-explicit-any -- Legacy API response shapes are being progressively typed. */

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, getStoredUser, getToken, unwrap } from "../../lib/api";

type Course = {
  id: string;
  title: string;
  slug: string;
  description: string;
  status: string;
  topics: Topic[];
  _count?: {
    enrollments: number;
    assessments: number;
    assignments: number;
  };
};

type Topic = {
  id: string;
  title: string;
  description?: string;
  position: number;
  lessons: Lesson[];
};

type Lesson = {
  id: string;
  title: string;
  content?: string;
  videoUrl?: string | null;
  position: number;
  isPublished: boolean;
};

const panel: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #e5e7eb",
  borderRadius: 14,
  padding: 22,
  marginBottom: 20
};

const field: React.CSSProperties = {
  width: "100%",
  padding: "11px 13px",
  border: "1px solid #d1d5db",
  borderRadius: 8,
  marginTop: 6,
  marginBottom: 14,
  fontSize: 14,
  boxSizing: "border-box"
};

const primary: React.CSSProperties = {
  border: 0,
  borderRadius: 8,
  padding: "11px 17px",
  background: "#4f46e5",
  color: "white",
  fontWeight: 600,
  cursor: "pointer"
};

const secondary: React.CSSProperties = {
  ...primary,
  background: "#eef2ff",
  color: "#4338ca"
};

export default function InstructorPage() {
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourse, setSelectedCourse] = useState("");
  const [selectedTopic, setSelectedTopic] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [courseTitle, setCourseTitle] = useState("");
  const [courseSlug, setCourseSlug] = useState("");
  const [courseDescription, setCourseDescription] = useState("");

  const [topicTitle, setTopicTitle] = useState("");
  const [topicDescription, setTopicDescription] = useState("");

  const [lessonTitle, setLessonTitle] = useState("");
  const [lessonContent, setLessonContent] = useState("");
  const [lessonVideo, setLessonVideo] = useState("");

  const role = String(user?.role || "").toUpperCase();
  const allowed = ["INSTRUCTOR", "COURSE_AUTHOR", "ADMIN"].includes(role);

  const activeCourse = courses.find(c => c.id === selectedCourse);
  const activeTopic = activeCourse?.topics.find(t => t.id === selectedTopic);

  const loadCourses = useCallback(async () => {
    setError("");

    try {
      const result = unwrap<any>(await api("/api/v1/courses/mine"));
      const items = Array.isArray(result) ? result : result?.data || [];
      setCourses(items);
    } catch (e: any) {
      setError(e?.message || "Unable to load courses.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setUser(getStoredUser());

      if (!getToken()) {
        router.replace("/");
        return;
      }

      void loadCourses();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadCourses, router]);

  function slugify(value: string) {
    return value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }

  async function createCourse(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);

    try {
      const result: any = await api("/api/v1/courses", {
        method: "POST",
        body: JSON.stringify({
          title: courseTitle.trim(),
          slug: courseSlug.trim(),
          description: courseDescription.trim()
        })
      });

      const created = result.course;
      setCourseTitle("");
      setCourseSlug("");
      setCourseDescription("");
      setMessage("Course created successfully.");
      await loadCourses();

      if (created?.id) setSelectedCourse(created.id);
    } catch (e: any) {
      setError(e?.message || "Could not create course.");
    } finally {
      setBusy(false);
    }
  }

  async function createTopic(event: React.FormEvent) {
    event.preventDefault();
    if (!activeCourse) return;

    setError("");
    setMessage("");
    setBusy(true);

    try {
      await api(`/api/v1/learning/courses/${activeCourse.id}/topics`, {
        method: "POST",
        body: JSON.stringify({
          title: topicTitle.trim(),
          description: topicDescription.trim(),
          position: activeCourse.topics.length + 1
        })
      });

      setTopicTitle("");
      setTopicDescription("");
      setMessage("Topic created successfully.");
      await loadCourses();
    } catch (e: any) {
      setError(e?.message || "Could not create topic.");
    } finally {
      setBusy(false);
    }
  }

  async function createLesson(event: React.FormEvent) {
    event.preventDefault();
    if (!activeTopic) return;

    setError("");
    setMessage("");
    setBusy(true);

    try {
      const body: any = {
        title: lessonTitle.trim(),
        content: lessonContent.trim(),
        position: activeTopic.lessons.length + 1
      };

      if (lessonVideo.trim()) {
        body.videoUrl = lessonVideo.trim();
      }

      await api(`/api/v1/learning/topics/${activeTopic.id}/lessons`, {
        method: "POST",
        body: JSON.stringify(body)
      });

      setLessonTitle("");
      setLessonContent("");
      setLessonVideo("");
      setMessage("Lesson created successfully.");
      await loadCourses();
    } catch (e: any) {
      setError(e?.message || "Could not create lesson.");
    } finally {
      setBusy(false);
    }
  }

  async function publishCourse() {
    if (!activeCourse) return;

    const lessonCount = activeCourse.topics.reduce(
      (total, topic) => total + topic.lessons.length,
      0
    );

    if (lessonCount === 0) {
      setError("Add at least one lesson before publishing.");
      return;
    }

    if (!window.confirm(
      "Publish this course? Its lessons will become visible to enrolled learners."
    )) return;

    setError("");
    setMessage("");
    setBusy(true);

    try {
      await api(`/api/v1/learning/courses/${activeCourse.id}/publish`, {
        method: "PATCH"
      });

      setMessage("Course published successfully.");
      await loadCourses();
    } catch (e: any) {
      setError(e?.message || "Could not publish course.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <main style={{ padding: 40 }}>Loading instructor workspace...</main>;
  }

  if (!allowed) {
    return (
      <main style={{ maxWidth: 700, margin: "70px auto", padding: 24 }}>
        <h1>Instructor access required</h1>
        <p>Your account does not have an instructor, course author or administrator role.</p>
        <button style={secondary} onClick={() => router.push("/")}>
          Return to learner workspace
        </button>
      </main>
    );
  }

  return (
    <main style={{
      minHeight: "100vh",
      background: "#f5f7fb",
      color: "#172033",
      padding: "28px 4%",
      fontFamily: "Arial, sans-serif"
    }}>
      <div style={{
        maxWidth: 1180,
        margin: "0 auto"
      }}>
        <header style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 16,
          flexWrap: "wrap",
          marginBottom: 28
        }}>
          <div>
            <div style={{ color: "#4f46e5", fontWeight: 700, fontSize: 13 }}>
              EDUSPHERE · AUTHORING STUDIO
            </div>
            <h1 style={{ fontSize: 30, margin: "8px 0" }}>
              Instructor workspace
            </h1>
            <p style={{ color: "#64748b", margin: 0 }}>
              Welcome, {user?.name || user?.email || "Instructor"}
            </p>
          </div>

          <div style={{ display: "flex", gap: 10 }}>
            <button style={secondary} onClick={() => router.push("/")}>
              Learner workspace
            </button>
            <button
              style={secondary}
              onClick={() => {
                localStorage.removeItem("edusphere_access_token");
                localStorage.removeItem("edusphere_user");
                router.push("/");
              }}
            >
              Sign out
            </button>
          </div>
        </header>

        {error && (
          <div role="alert" style={{
            ...panel,
            borderColor: "#fecaca",
            background: "#fef2f2",
            color: "#b91c1c"
          }}>
            {error}
          </div>
        )}

        {message && (
          <div role="status" style={{
            ...panel,
            borderColor: "#bbf7d0",
            background: "#f0fdf4",
            color: "#166534"
          }}>
            {message}
          </div>
        )}

        <section style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))",
          gap: 14,
          marginBottom: 22
        }}>
          {[
            ["Total courses", courses.length],
            ["Published", courses.filter(c => c.status === "PUBLISHED").length],
            ["Total topics", courses.reduce((n, c) => n + c.topics.length, 0)],
            ["Total lessons", courses.reduce(
              (n, c) => n + c.topics.reduce((x, t) => x + t.lessons.length, 0), 0
            )]
          ].map(([label, value]) => (
            <div key={String(label)} style={panel}>
              <div style={{ color: "#64748b", fontSize: 13 }}>{label}</div>
              <div style={{ fontSize: 28, fontWeight: 700, marginTop: 8 }}>{value}</div>
            </div>
          ))}
        </section>

        <section style={panel}>
          <h2 style={{ marginTop: 0 }}>Create a course</h2>
          <form onSubmit={createCourse}>
            <label>
              Course title
              <input
                required
                minLength={3}
                maxLength={150}
                style={field}
                value={courseTitle}
                onChange={e => {
                  setCourseTitle(e.target.value);
                  setCourseSlug(slugify(e.target.value));
                }}
                placeholder="Example: Full Stack Web Development"
              />
            </label>

            <label>
              URL slug
              <input
                required
                minLength={3}
                maxLength={170}
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                style={field}
                value={courseSlug}
                onChange={e => setCourseSlug(slugify(e.target.value))}
                placeholder="full-stack-web-development"
              />
            </label>

            <label>
              Description
              <textarea
                maxLength={10000}
                rows={3}
                style={field}
                value={courseDescription}
                onChange={e => setCourseDescription(e.target.value)}
                placeholder="Describe what learners will learn..."
              />
            </label>

            <button style={primary} disabled={busy}>
              {busy ? "Saving..." : "Create course"}
            </button>
          </form>
        </section>

        <section style={panel}>
          <div style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap"
          }}>
            <div>
              <h2 style={{ margin: "0 0 5px" }}>Your courses</h2>
              <p style={{ color: "#64748b", margin: 0 }}>
                Select a course to manage its curriculum.
              </p>
            </div>
            <button style={secondary} onClick={loadCourses}>Refresh courses</button>
          </div>

          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))",
            gap: 12,
            marginTop: 18
          }}>
            {courses.map(course => (
              <button
                key={course.id}
                onClick={() => {
                  setSelectedCourse(course.id);
                  setSelectedTopic("");
                  setError("");
                  setMessage("");
                }}
                style={{
                  textAlign: "left",
                  padding: 16,
                  borderRadius: 10,
                  border: selectedCourse === course.id
                    ? "2px solid #4f46e5"
                    : "1px solid #e5e7eb",
                  background: selectedCourse === course.id ? "#eef2ff" : "#fff",
                  cursor: "pointer",
                  color: "#172033"
                }}
              >
                <strong>{course.title}</strong>
                <div style={{
                  fontSize: 12,
                  marginTop: 8,
                  color: course.status === "PUBLISHED" ? "#15803d" : "#b45309"
                }}>
                  {course.status}
                </div>
                <div style={{ fontSize: 12, color: "#64748b", marginTop: 7 }}>
                  {course.topics.length} topics · {
                    course.topics.reduce((n, t) => n + t.lessons.length, 0)
                  } lessons
                </div>
              </button>
            ))}
          </div>

          {!courses.length && (
            <p style={{ color: "#64748b", marginTop: 20 }}>
              No courses found. Create your first course above.
            </p>
          )}
        </section>

        {activeCourse && (
          <>
            <section style={panel}>
              <div style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                flexWrap: "wrap"
              }}>
                <div>
                  <div style={{ color: "#64748b", fontSize: 12 }}>SELECTED COURSE</div>
                  <h2 style={{ margin: "6px 0" }}>{activeCourse.title}</h2>
                  <p style={{ color: "#64748b", margin: 0 }}>
                    {activeCourse.description || "No description provided."}
                  </p>
                </div>
                <button
                  style={primary}
                  disabled={busy || activeCourse.status === "PUBLISHED"}
                  onClick={publishCourse}
                >
                  {activeCourse.status === "PUBLISHED" ? "Published" : "Publish course"}
                </button>
              </div>

              <div style={{
                display: "flex",
                gap: 22,
                flexWrap: "wrap",
                marginTop: 18,
                color: "#475569",
                fontSize: 13
              }}>
                <span>Enrollments: {activeCourse._count?.enrollments ?? 0}</span>
                <span>Assessments: {activeCourse._count?.assessments ?? 0}</span>
                <span>Assignments: {activeCourse._count?.assignments ?? 0}</span>
              </div>
            </section>

            <section style={panel}>
              <h2 style={{ marginTop: 0 }}>Course curriculum</h2>

              {activeCourse.topics.map(topic => (
                <div key={topic.id} style={{
                  border: "1px solid #e5e7eb",
                  borderRadius: 10,
                  padding: 15,
                  marginBottom: 12
                }}>
                  <button
                    onClick={() => setSelectedTopic(
                      selectedTopic === topic.id ? "" : topic.id
                    )}
                    style={{
                      border: 0,
                      background: "transparent",
                      cursor: "pointer",
                      textAlign: "left",
                      width: "100%",
                      color: "#172033",
                      fontSize: 15
                    }}
                  >
                    <strong>Topic {topic.position}: {topic.title}</strong>
                    <span style={{ color: "#64748b", marginLeft: 10 }}>
                      {topic.lessons.length} lessons
                    </span>
                  </button>

                  {selectedTopic === topic.id && (
                    <div style={{ marginTop: 14, paddingLeft: 12 }}>
                      {topic.lessons.map(lesson => (
                        <div key={lesson.id} style={{
                          borderTop: "1px solid #e5e7eb",
                          padding: "12px 0"
                        }}>
                          <strong>{lesson.position}. {lesson.title}</strong>
                          <div style={{ fontSize: 12, color: "#64748b", marginTop: 5 }}>
                            {lesson.isPublished ? "Published" : "Draft"}
                            {lesson.videoUrl ? " · Video attached" : ""}
                          </div>
                        </div>
                      ))}
                      {!topic.lessons.length && (
                        <p style={{ color: "#64748b" }}>No lessons in this topic yet.</p>
                      )}
                    </div>
                  )}
                </div>
              ))}

              {!activeCourse.topics.length && (
                <p style={{ color: "#64748b" }}>Add the first topic below.</p>
              )}
            </section>

            <section style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))",
              gap: 18
            }}>
              <div style={panel}>
                <h2 style={{ marginTop: 0 }}>Add a topic</h2>
                <form onSubmit={createTopic}>
                  <label>
                    Topic title
                    <input
                      required
                      minLength={2}
                      maxLength={150}
                      style={field}
                      value={topicTitle}
                      onChange={e => setTopicTitle(e.target.value)}
                      placeholder="Example: Introduction"
                    />
                  </label>
                  <label>
                    Description
                    <textarea
                      rows={3}
                      maxLength={5000}
                      style={field}
                      value={topicDescription}
                      onChange={e => setTopicDescription(e.target.value)}
                    />
                  </label>
                  <button style={primary} disabled={busy}>Add topic</button>
                </form>
              </div>

              <div style={panel}>
                <h2 style={{ marginTop: 0 }}>Add a lesson</h2>
                <form onSubmit={createLesson}>
                  <label>
                    Select topic
                    <select
                      required
                      style={field}
                      value={selectedTopic}
                      onChange={e => setSelectedTopic(e.target.value)}
                    >
                      <option value="">Choose a topic</option>
                      {activeCourse.topics.map(topic => (
                        <option key={topic.id} value={topic.id}>
                          {topic.position}. {topic.title}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    Lesson title
                    <input
                      required
                      minLength={2}
                      maxLength={150}
                      style={field}
                      value={lessonTitle}
                      onChange={e => setLessonTitle(e.target.value)}
                      placeholder="Example: What is HTML?"
                    />
                  </label>

                  <label>
                    Lesson content
                    <textarea
                      rows={5}
                      maxLength={50000}
                      style={field}
                      value={lessonContent}
                      onChange={e => setLessonContent(e.target.value)}
                      placeholder="Write lesson content..."
                    />
                  </label>

                  <label>
                    Video URL (optional)
                    <input
                      type="url"
                      style={field}
                      value={lessonVideo}
                      onChange={e => setLessonVideo(e.target.value)}
                      placeholder="https://example.com/video"
                    />
                  </label>

                  <button
                    style={primary}
                    disabled={busy || !selectedTopic}
                  >
                    Add lesson
                  </button>
                </form>
              </div>
            </section>
          </>
        )}

        <footer style={{
          color: "#94a3b8",
          fontSize: 12,
          padding: "20px 0",
          textAlign: "center"
        }}>
          EduSphere · Instructor Authoring Workspace
        </footer>
      </div>
    </main>
  );
}
