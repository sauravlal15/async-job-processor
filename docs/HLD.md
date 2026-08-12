# HLD — Async Job Processor at Scale

This document is a high-level design for running the system beyond the assessment prototype: **~1M to 50M+ jobs**, where **each job may run for hours or ~1 day**.

The current app (in-memory Map + single-process queue) is fine for demos. At this scale it must become **durable, distributed, and observable**.

---

## 1. Problem shape

| Dimension | Implication |
| --- | --- |
| **Volume** (1M → 50M+ jobs) | Job metadata cannot live in one process memory; need a durable store + indexed queries |
| **Duration** (~1 day / job) | Workers must use **leases / heartbeats**; crashes must not leave jobs stuck forever |
| **Throughput** | Submit API and workers must scale independently (many API pods, many worker pods) |
| **Results** | Day-long jobs often produce large outputs → store results in object storage, not in the job row |
| **Ops** | Need retry, DLQ, metrics, alerts, and cost control on long-running compute |

---

## 2. Current system (assessment) — simple boxes

```mermaid
flowchart TB
  UI[Browser Dashboard]
  API[HTTP API - one process]
  STORE[In-memory Job Store]
  Q[In-process Queue]
  W[Worker Pool - same process]

  UI --> API
  API --> STORE
  API --> Q
  Q --> W
  W --> STORE
```

**Limits at scale:** process restart loses all jobs; one machine caps concurrency; no lease/heartbeat for day-long work; listing “all jobs” does not work at millions of rows.

---

## 3. Target HLD (1M–50M+ jobs, long-running) — simple boxes

```mermaid
flowchart TB
  subgraph clients [Clients]
    UI[Dashboard / UI]
    INT[Internal services / batch submitters]
  end

  subgraph edge [Edge]
    LB[Load Balancer]
    API[API Service - stateless N replicas]
  end

  subgraph control [Control plane]
    META[(Job Metadata DB)]
    BROKER[(Durable Queue / Broker)]
    DLQ[(Dead Letter Queue)]
  end

  subgraph data [Data plane]
    OBJ[(Object Storage - payloads and results)]
    CACHE[(Optional cache / rate limits)]
  end

  subgraph compute [Compute plane]
    WP[Worker Fleet - M replicas]
    SCH[Scheduler / autoscaler]
  end

  subgraph observe [Observability]
    LOG[Logs]
    MET[Metrics]
    TRACE[Traces]
    ALERT[Alerts]
  end

  UI --> LB
  INT --> LB
  LB --> API
  API --> META
  API --> BROKER
  API --> OBJ
  API --> CACHE
  BROKER --> WP
  WP --> META
  WP --> OBJ
  WP --> DLQ
  SCH --> WP
  API --> LOG
  WP --> LOG
  API --> MET
  WP --> MET
  API --> TRACE
  WP --> TRACE
  MET --> ALERT
```

### Box responsibilities (one line each)

| Box | Role |
| --- | --- |
| **API Service** | Accept jobs, validate, write metadata, enqueue ID, return 202 — never runs the work |
| **Job Metadata DB** | Source of truth for id, state, timestamps, lease owner, attempts, pointers to payload/result |
| **Durable Queue** | Holds runnable job IDs; survives restarts; supports many consumers |
| **Worker Fleet** | Pull jobs, hold lease + heartbeat, run work (up to ~1 day), write result, mark done/fail |
| **Object Storage** | Large payloads/results/logs; DB only keeps URLs / keys |
| **DLQ** | Jobs that exceed retries or are poison messages |
| **Scheduler / autoscaler** | Scale workers on queue depth / age; optional priority lanes |
| **Observability** | SLOs: enqueue latency, queue lag, lease expiry rate, success/fail, cost |

---

## 4. Job lifecycle at scale

```mermaid
flowchart LR
  NEW[queued] --> RUN[running + lease]
  RUN --> DONE[completed]
  RUN --> FAIL[failed]
  RUN --> RETRY[requeued]
  RETRY --> RUN
  FAIL --> DLQBOX[dead_letter]
  RUN -.->|lease expired / worker dead| RETRY
```

**Long-running essentials**

1. **Lease** — worker claims job for a time window (e.g. 5–15 min).
2. **Heartbeat** — worker renews lease while still working (even for a multi-day job).
3. **Reclaim** — if heartbeat stops, another worker may pick the job up (idempotent handlers).
4. **Idempotency** — same job ID may be attempted more than once; work must be safe to resume or restart.
5. **Progress** — optional `progress` / checkpoint field so UI and ops can see multi-hour jobs move.

---

## 5. Scale bands — what changes

```mermaid
flowchart LR
  subgraph low [Up to ~1M jobs]
    A1[Managed Postgres or Redis]
    A2[Single queue]
    A3[Modest worker fleet]
  end

  subgraph high [Tens of millions+]
    B1[Sharded / partitioned metadata]
    B2[Queue partitions by tenant or type]
    B3[Large autoscaled worker fleets]
    B4[Hot / cold storage for old jobs]
  end

  low --> high
```

| Concern | ~1M jobs | 50M+ jobs |
| --- | --- | --- |
| **Metadata** | One Postgres (or Redis + Postgres) | Partition / shard by time or tenant; archive completed jobs |
| **Queue** | One stream/topic (Redis/SQS/Kafka) | Partitioned queues; priority / fair queues per tenant |
| **List UI** | Cursor pagination + filters | Never “list all”; search by id / tenant / time window |
| **Results** | Small JSON in DB OK | Always object storage; DB holds pointer + size/hash |
| **Workers** | Fixed fleet | Autoscale on lag; separate pools for long vs short jobs |
| **Cost** | Secondary | Spot/preemptible for long jobs + checkpointing becomes important |

---

## 6. What we must consider (checklist)

### Durability & correctness
- Persist job metadata before acknowledging submit
- At-least-once delivery + **idempotent** workers
- Lease + heartbeat for day-long jobs
- Explicit retry policy and DLQ
- Exactly-once is usually not required; **exactly-once effect** via idempotency keys is

### Capacity & isolation
- Separate **API** scale from **worker** scale
- Separate queues for short vs long jobs so a 1-day job does not block quick ones
- Per-tenant quotas / fair scheduling so one customer cannot starve others
- Backpressure: reject or slow ingest when queue lag exceeds SLO

### Data model
- Job row stays small: state, lease, attempts, payload_uri, result_uri
- Index: `(state, created_at)`, `(tenant_id, created_at)`, `id`
- TTL / archive completed jobs so the hot table stays manageable

### API & UX
- Submit returns immediately (`202` + id)
- Status by id (cheap); list only paginated / filtered
- Replace “poll all jobs every 2s” with: poll one job, or SSE for a small watch set, or push on state change
- Show progress / last heartbeat for long jobs

### Operations
- Metrics: queue depth, oldest job age, active leases, fail rate, worker utilization
- Alerts: lease reclaim spike, DLQ growth, lag > threshold
- Runbooks: poison job, stuck running, drain queue, pause ingest
- Cost: CPU-hours for day-long jobs; preemptible + checkpoint

### Security
- AuthN/AuthZ on submit and status
- Payload/result isolation per tenant
- Audit log for who submitted / cancelled

---

## 7. Suggested building blocks (concrete mapping)

| HLD box | Example choices |
| --- | --- |
| API | Stateless Node/Go services behind LB |
| Metadata DB | PostgreSQL (partitioned) |
| Queue | Redis Streams, SQS, RabbitMQ, or Kafka |
| Workers | Autoscaled pods / Droplets; one long job per worker slot |
| Object storage | S3-compatible (Spaces, S3, GCS) |
| Observability | OpenTelemetry → Prometheus / Grafana / vendor APM |

---

## 8. How this relates to today’s code

| Today ([ARCHITECTURE.md](./ARCHITECTURE.md)) | Scale HLD |
| --- | --- |
| In-memory `JobStore` + mutex | Job Metadata DB |
| In-process `AsyncQueue` | Durable broker |
| Same-process worker pool | Worker fleet + leases |
| Result JSON on job row | Object storage pointer |
| Poll full job list | Paginated / by-id status |

The assessment stack proves the **control flow** (submit → queue → worker → status). The HLD above is what you evolve toward when volume and job duration explode.
