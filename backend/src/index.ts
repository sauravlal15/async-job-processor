import cors from "cors";
import express from "express";
import { JobStore } from "./jobStore.js";
import { AsyncQueue } from "./queue.js";
import { createJobsRouter } from "./routes.js";
import { WorkerPool } from "./workerPool.js";

const PORT = Number(process.env.PORT) || 3001;
const WORKER_CONCURRENCY = Number(process.env.WORKER_CONCURRENCY) || 2;

const store = new JobStore();
const queue = new AsyncQueue<string>();
const workers = new WorkerPool(store, queue, WORKER_CONCURRENCY);

const app = express();
app.use(cors());
app.use(express.json({ limit: "100kb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, workers: workers.getStats() });
});

app.use("/api/jobs", createJobsRouter(store, queue));

app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
);

workers.start();

app.listen(PORT, () => {
  console.log(`API listening on http://localhost:${PORT}`);
  console.log(`Worker concurrency: ${WORKER_CONCURRENCY}`);
});
