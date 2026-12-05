/* eslint-disable @typescript-eslint/no-explicit-any -- Legacy API helper */
const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:4100";

export type ApiResult<T = any> = {
  data?: T;
  message?: string;
  [key: string]: any;
};

export function getToken() {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("edusphere_access_token");
}

export function saveSession(accessToken: string, user?: any) {
  localStorage.setItem("edusphere_access_token", accessToken);
  if (user) localStorage.setItem("edusphere_user", JSON.stringify(user));
}

export function clearSession() {
  if (typeof window === "undefined") return;
  localStorage.removeItem("edusphere_access_token");
  localStorage.removeItem("edusphere_user");
}

export function getStoredUser() {
  if (typeof window === "undefined") return null;
  try {
    const value = localStorage.getItem("edusphere_user");
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}

export async function api<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getToken();

  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let response: Response;

  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
      cache: "no-store",
    });
  } catch {
    throw new Error("Cannot connect to EduSphere API. Check that the API is running.");
  }

  const text = await response.text();
  let result: any = {};

  try {
    result = text ? JSON.parse(text) : {};
  } catch {
    result = { message: text };
  }

  if (!response.ok) {
    if (response.status === 401) {
      clearSession();
    }
    throw new Error(
      result.message ||
      result.error ||
      `Request failed with status ${response.status}`
    );
  }

  return result as T;
}

export function unwrap<T = any>(result: any): T {
  if (result && result.data !== undefined) return result.data;
  return result;
}
