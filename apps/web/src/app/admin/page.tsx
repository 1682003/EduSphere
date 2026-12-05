"use client";

import { useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:4101";

type Stats = {
  users: number;
  learners: number;
  instructors: number;
  courses: number;
  publishedCourses: number;
  enrollments: number;
  lessons: number;
  assessmentAttempts: number;
  assignmentSubmissions: number;
  certificates: number;
};

type User = {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
};

type Course = {
  id: string;
  title: string;
  slug: string;
  status: string;
  instructor: { name: string };
  _count: { topics: number; enrollments: number };
};

export default function AdminDashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"overview" | "users" | "courses">("overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function request(path: string) {
    const token = localStorage.getItem("edusphere_access_token");

    const response = await fetch(`${API}/api/v1/admin/${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      cache: "no-store"
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || `Request failed: ${response.status}`);
    }

    return result;
  }

  async function loadDashboard() {
    setLoading(true);
    setError("");

    try {
      const [overview, userResult, courseResult] = await Promise.all([
        request("overview"),
        request("users?limit=10"),
        request("courses?limit=10")
      ]);

      setStats(overview.data);
      setUsers(userResult.data);
      setCourses(courseResult.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load dashboard");
    } finally {
      setLoading(false);
    }
  }

  async function searchData(value: string) {
    setSearch(value);

    try {
      if (tab === "users") {
        const result = await request(
          `users?limit=30&search=${encodeURIComponent(value)}`
        );
        setUsers(result.data);
      } else if (tab === "courses") {
        const result = await request(
          `courses?limit=30&search=${encodeURIComponent(value)}`
        );
        setCourses(result.data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed");
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDashboard();
    }, 0);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cards = stats
    ? [
        ["Total Users", stats.users],
        ["Learners", stats.learners],
        ["Instructors", stats.instructors],
        ["Total Courses", stats.courses],
        ["Published Courses", stats.publishedCourses],
        ["Enrollments", stats.enrollments],
        ["Lessons", stats.lessons],
        ["Assessment Attempts", stats.assessmentAttempts],
        ["Assignment Submissions", stats.assignmentSubmissions],
        ["Certificates Issued", stats.certificates]
      ]
    : [];

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-5 md:p-10">
      <div className="max-w-7xl mx-auto">
        <header className="flex flex-wrap justify-between items-center gap-4 mb-9">
          <div>
            <p className="text-sm text-blue-400 font-semibold">EDUSPHERE</p>
            <h1 className="text-3xl font-bold mt-2">Administration</h1>
            <p className="text-slate-400 mt-1">
              Platform management and learning analytics
            </p>
          </div>

          <button
            onClick={loadDashboard}
            className="rounded-lg bg-blue-600 hover:bg-blue-500 px-5 py-3"
          >
            Refresh Data
          </button>
        </header>

        <nav className="flex gap-3 mb-7 flex-wrap">
          {(["overview", "users", "courses"] as const).map(item => (
            <button
              key={item}
              onClick={() => {
                setTab(item);
                setSearch("");
              }}
              className={`px-5 py-3 rounded-lg capitalize ${
                tab === item ? "bg-blue-600" : "bg-slate-800"
              }`}
            >
              {item}
            </button>
          ))}
        </nav>

        {error && (
          <div className="bg-red-950 border border-red-700 rounded-xl p-4 mb-6">
            {error}
          </div>
        )}

        {loading ? (
          <p className="text-slate-400">Loading administration data...</p>
        ) : (
          <>
            {tab === "overview" && (
              <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                {cards.map(([label, value]) => (
                  <article
                    key={String(label)}
                    className="bg-slate-900 border border-slate-800 rounded-xl p-5"
                  >
                    <p className="text-sm text-slate-400">{label}</p>
                    <p className="text-3xl font-bold mt-3">
                      {Number(value).toLocaleString()}
                    </p>
                  </article>
                ))}
              </section>
            )}

            {tab !== "overview" && (
              <section className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <input
                  value={search}
                  onChange={event => searchData(event.target.value)}
                  placeholder={`Search ${tab}...`}
                  className="w-full bg-slate-800 rounded-lg p-3 mb-5 outline-none"
                />

                {tab === "users" && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="text-slate-400 border-b border-slate-700">
                        <tr>
                          <th className="p-3">Name</th>
                          <th className="p-3">Email</th>
                          <th className="p-3">Role</th>
                          <th className="p-3">Joined</th>
                        </tr>
                      </thead>
                      <tbody>
                        {users.map(user => (
                          <tr key={user.id} className="border-b border-slate-800">
                            <td className="p-3">{user.name}</td>
                            <td className="p-3">{user.email}</td>
                            <td className="p-3">{user.role}</td>
                            <td className="p-3">
                              {new Date(user.createdAt).toLocaleDateString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {tab === "courses" && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="text-slate-400 border-b border-slate-700">
                        <tr>
                          <th className="p-3">Course</th>
                          <th className="p-3">Instructor</th>
                          <th className="p-3">Status</th>
                          <th className="p-3">Topics</th>
                          <th className="p-3">Enrollments</th>
                        </tr>
                      </thead>
                      <tbody>
                        {courses.map(course => (
                          <tr key={course.id} className="border-b border-slate-800">
                            <td className="p-3">{course.title}</td>
                            <td className="p-3">{course.instructor?.name || "—"}</td>
                            <td className="p-3">{course.status}</td>
                            <td className="p-3">{course._count.topics}</td>
                            <td className="p-3">{course._count.enrollments}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}
          </>
        )}

        <footer className="text-slate-500 text-sm mt-10">
          EduSphere Administration · Protected administrator access
        </footer>
      </div>
    </main>
  );
}
