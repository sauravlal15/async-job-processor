export type JobState = "queued" | "running" | "completed" | "failed";

export type JobType = "echo" | "delay" | "fail";

export interface JobPayload {
  [key: string]: unknown;
}

export interface Job {
  id: string;
  type: JobType;
  payload: JobPayload;
  state: JobState;
  result: unknown | null;
  error: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface CreateJobInput {
  type: JobType;
  payload?: JobPayload;
}
