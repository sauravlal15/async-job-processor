import { v4 as uuidv4 } from "uuid";
import type { CreateJobInput, Job, JobState } from "./types.js";

/**
 * In-memory job store with a simple async mutex so HTTP handlers
 * and background workers never race on the same Map.
 */
export class JobStore {
  private jobs = new Map<string, Job>();
  private mutex = Promise.resolve();

  private async withLock<T>(fn: () => T): Promise<T> {
    let release!: () => void;
    const wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    const previous = this.mutex;
    this.mutex = previous.then(() => wait);
    await previous;
    try {
      return fn();
    } finally {
      release();
    }
  }

  create(input: CreateJobInput): Promise<Job> {
    return this.withLock(() => {
      const job: Job = {
        id: uuidv4(),
        type: input.type,
        payload: input.payload ?? {},
        state: "queued",
        result: null,
        error: null,
        createdAt: new Date().toISOString(),
        startedAt: null,
        finishedAt: null,
      };
      this.jobs.set(job.id, job);
      return { ...job, payload: { ...job.payload } };
    });
  }

  get(id: string): Promise<Job | undefined> {
    return this.withLock(() => {
      const job = this.jobs.get(id);
      return job ? { ...job, payload: { ...job.payload } } : undefined;
    });
  }

  list(): Promise<Job[]> {
    return this.withLock(() => {
      return [...this.jobs.values()]
        .map((job) => ({ ...job, payload: { ...job.payload } }))
        .sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
    });
  }

  update(
    id: string,
    patch: Partial<Pick<Job, "state" | "result" | "error" | "startedAt" | "finishedAt">>
  ): Promise<Job | undefined> {
    return this.withLock(() => {
      const job = this.jobs.get(id);
      if (!job) return undefined;
      Object.assign(job, patch);
      return { ...job, payload: { ...job.payload } };
    });
  }

  setState(id: string, state: JobState): Promise<Job | undefined> {
    const now = new Date().toISOString();
    if (state === "running") {
      return this.update(id, { state, startedAt: now, error: null });
    }
    if (state === "completed" || state === "failed") {
      return this.update(id, { state, finishedAt: now });
    }
    return this.update(id, { state });
  }
}
