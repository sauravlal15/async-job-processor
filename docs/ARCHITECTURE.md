# Architecture — Async Job Processing System

## Goal

Build a REST API backed by an asynchronous job queue that:

1. Accepts work submissions and returns a job ID immediately
2. Processes jobs in the background via a worker pool
3. Exposes job status / list endpoints
4. Powers a small dashboard that submits jobs and watches status update live

## High-Level Flow

```mermaid
flowchart LR
  Browser["Browser Dashboard"]
  API["HTTP API<br/>(Express)"]
  Store["Job Store<br/>(in-memory Map + mutex)"]
  Queue["Job Queue<br/>(async queue)"]
  Workers["Worker Pool<br/>(N concurrent workers)"]

  Browser -->|"POST /api/jobs"| API
  Browser -->|"GET /api/jobs<br/>GET /api/jobs/:id<br/>(poll every 2s)"| API
  API -->|"create job<br/>state=queued"| Store
  API -->|"enqueue jobId"| Queue
  Queue -->|"pull next job"| Workers
  Workers -->|"state=running → completed/failed<br/>write result"| Store
  API -->|"read job(s)"| Store
```

## Sequence: Submit → Process → Observe

```mermaid
sequenceDiagram
  participant UI as Dashboard
  participant API as HTTP API
  participant Store as Job Store
  participant Q as Queue
  participant W as Worker

  UI->>API: POST /api/jobs { type, payload }
  API->>Store: create(job) [queued]
  API->>Q: enqueue(jobId)
  API-->>UI: 202 { id, state: queued }

  loop Poll every 2s
    UI->>API: GET /api/jobs
    API->>Store: list()
    API-->>UI: jobs[]
  end

  W->>Q: dequeue()
  W->>Store: update(running)
  W->>W: simulateWork(sleep)
  alt success
    W->>Store: update(completed, result)
  else failure
    W->>Store: update(failed, error)
  end
```

## Components

| Layer | Responsibility |
| --- | --- |
| **Frontend** | Submit form, jobs table, polling for live updates, loading/empty/error UI |
| **HTTP API** | Validate payloads, create jobs, return status/list — never blocks on work |
| **Job Store** | Single source of truth for job records; mutex-guarded reads/writes |
| **Queue** | FIFO of job IDs waiting for a free worker |
| **Worker Pool** | Fixed concurrency; pulls IDs, runs mock work (`sleep`), writes final state |

## Job Lifecycle

```
queued → running → completed
                 ↘ failed
```

Fields stored per job:

- `id` (UUID)
- `type` (e.g. `echo`, `delay`, `fail`)
- `payload` (JSON object)
- `state` (`queued` | `running` | `completed` | `failed`)
- `result` / `error`
- `createdAt`, `startedAt`, `finishedAt`

## Concurrency Control

The HTTP layer and workers both touch job state. Safety is guaranteed by:

1. **Mutex around the Job Store** — all create/read/update/list operations acquire a lock so status updates never race.
2. **Queue as the only handoff** — workers never pull from HTTP; they only dequeue IDs.
3. **Immutable job IDs** — once created, identity never changes; only mutable fields are state/result/timestamps.

## Live Updates Choice: Polling

The dashboard polls `GET /api/jobs` every ~2 seconds.

| Approach | Pros | Cons |
| --- | --- | --- |
| **Polling (chosen)** | Simple, works through proxies, easy to reason about | Slight delay, extra requests |
| SSE | Efficient push, one-way stream | Needs keep-alive / reconnect logic |
| WebSockets | Bi-directional, lowest latency | Heavier infra for this scope |

Polling fits a 3-hour assessment and still demonstrates live UX. Interval is tunable.

## Tech Stack

- **Backend:** Node.js + TypeScript + Express
- **Frontend:** React + Vite + TypeScript
- **Storage:** In-memory (sufficient for assessment; swapable for Redis/Postgres later)

## API Contract

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/jobs` | Submit job → `{ id, state }` (202) |
| `GET` | `/api/jobs/:id` | Job status + result |
| `GET` | `/api/jobs` | List all jobs (newest first) |
| `GET` | `/api/health` | Liveness check |

### Example submit body

```json
{
  "type": "delay",
  "payload": { "seconds": 3, "message": "hello" }
}
```

Job types for the mock worker:

- `echo` — returns payload immediately after a short sleep
- `delay` — sleeps `payload.seconds` (clamped), then returns payload
- `fail` — intentionally fails after a short sleep (demo of `failed` state)
