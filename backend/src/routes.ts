import { Router, type Request, type Response } from "express";
import type { JobStore } from "./jobStore.js";
import type { AsyncQueue } from "./queue.js";
import type { CreateJobInput, JobType } from "./types.js";

const ALLOWED_TYPES: JobType[] = ["echo", "delay", "fail"];

function isJobType(value: unknown): value is JobType {
  return typeof value === "string" && ALLOWED_TYPES.includes(value as JobType);
}

export function createJobsRouter(store: JobStore, queue: AsyncQueue<string>) {
  const router = Router();

  router.post("/", async (req: Request, res: Response) => {
    const body = req.body as Partial<CreateJobInput>;

    if (!isJobType(body.type)) {
      res.status(400).json({
        error: `Invalid or missing type. Allowed: ${ALLOWED_TYPES.join(", ")}`,
      });
      return;
    }

    if (
      body.payload !== undefined &&
      (typeof body.payload !== "object" ||
        body.payload === null ||
        Array.isArray(body.payload))
    ) {
      res.status(400).json({ error: "payload must be a JSON object" });
      return;
    }

    const job = await store.create({
      type: body.type,
      payload: body.payload,
    });

    queue.enqueue(job.id);

    res.status(202).json({
      id: job.id,
      state: job.state,
      type: job.type,
      createdAt: job.createdAt,
    });
  });

  router.get("/", async (_req: Request, res: Response) => {
    const jobs = await store.list();
    res.json({ jobs });
  });

  router.get("/:id", async (req: Request, res: Response) => {
    const job = await store.get(req.params.id);
    if (!job) {
      res.status(404).json({ error: "Job not found" });
      return;
    }
    res.json(job);
  });

  return router;
}
