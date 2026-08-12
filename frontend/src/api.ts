export type JobState = "queued" | "running" | "completed" | "failed";
export type JobType = "echo" | "delay" | "fail";

export interface Job {
  id: string;
  type: JobType;
  payload: Record<string, unknown>;
  state: JobState;
  result: unknown | null;
  error: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

// Empty base uses Vite dev proxy (/api → backend). Override with VITE_API_URL if needed.
const API_BASE = import.meta.env.VITE_API_URL ?? "";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data.error === "string" ? data.error : `Request failed (${res.status})`
    );
  }
  return data as T;
}

export function listJobs() {
  return request<{ jobs: Job[] }>("/api/jobs");
}

export function submitJob(body: {
  type: JobType;
  payload: Record<string, unknown>;
}) {
  return request<{ id: string; state: JobState; type: JobType; createdAt: string }>(
    "/api/jobs",
    { method: "POST", body: JSON.stringify(body) }
  );
}
