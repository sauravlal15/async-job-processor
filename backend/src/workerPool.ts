import type { JobStore } from "./jobStore.js";
import type { AsyncQueue } from "./queue.js";
import type { Job, JobType } from "./types.js";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function clampSeconds(raw: unknown, fallback = 2): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, 0.5), 15);
}

async function processJob(job: Job): Promise<unknown> {
  switch (job.type as JobType) {
    case "echo": {
      await sleep(800);
      return { echoed: job.payload };
    }
    case "delay": {
      const seconds = clampSeconds(job.payload.seconds, 3);
      await sleep(seconds * 1000);
      return {
        message: job.payload.message ?? "done",
        sleptSeconds: seconds,
      };
    }
    case "fail": {
      await sleep(1000);
      throw new Error(
        typeof job.payload.reason === "string"
          ? job.payload.reason
          : "Simulated job failure"
      );
    }
    default: {
      await sleep(500);
      return { ok: true, type: job.type, payload: job.payload };
    }
  }
}

export class WorkerPool {
  private running = false;
  private active = 0;

  constructor(
    private store: JobStore,
    private queue: AsyncQueue<string>,
    private concurrency = 2
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    for (let i = 0; i < this.concurrency; i++) {
      void this.loop(i + 1);
    }
    console.log(`[workers] started pool size=${this.concurrency}`);
  }

  stop(): void {
    this.running = false;
  }

  getStats() {
    return {
      concurrency: this.concurrency,
      active: this.active,
      queued: this.queue.size(),
    };
  }

  private async loop(workerId: number): Promise<void> {
    while (this.running) {
      const jobId = await this.queue.dequeue();
      if (!this.running) break;

      this.active += 1;
      console.log(`[worker ${workerId}] picked ${jobId}`);

      try {
        const job = await this.store.get(jobId);
        if (!job) {
          console.warn(`[worker ${workerId}] missing job ${jobId}`);
          continue;
        }

        await this.store.setState(jobId, "running");
        const result = await processJob(job);
        await this.store.update(jobId, {
          state: "completed",
          result,
          error: null,
          finishedAt: new Date().toISOString(),
        });
        console.log(`[worker ${workerId}] completed ${jobId}`);
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unknown error";
        await this.store.update(jobId, {
          state: "failed",
          result: null,
          error: message,
          finishedAt: new Date().toISOString(),
        });
        console.error(`[worker ${workerId}] failed ${jobId}: ${message}`);
      } finally {
        this.active -= 1;
      }
    }
  }
}
