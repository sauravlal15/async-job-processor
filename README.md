# Async Job Processor

Full-stack async job queue + status dashboard for the IC3 Technical Assessment (Q2).

## What this is

- **Backend:** TypeScript / Express REST API with an in-memory FIFO queue and a concurrent worker pool
- **Frontend:** React dashboard to submit jobs and watch states update live (polling)
- **Architecture:** see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)

## Quick start

### 1. Backend (port 3001)

```bash
cd backend
npm install
npm run dev
```

### 2. Frontend (port 5173)

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173

## API

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/jobs` | Submit a job (returns immediately with `id`) |
| `GET` | `/api/jobs` | List all jobs |
| `GET` | `/api/jobs/:id` | Get one job |
| `GET` | `/api/health` | Health + worker stats |

### Submit example

```bash
curl -s -X POST http://localhost:3001/api/jobs \
  -H 'Content-Type: application/json' \
  -d '{"type":"delay","payload":{"seconds":3,"message":"hello"}}'
```

Job types: `echo`, `delay`, `fail`

## Job states

`queued` → `running` → `completed` | `failed`

## Project layout

```
async-job-processor/
├── docs/ARCHITECTURE.md   # flow diagram + design decisions
├── backend/               # API + queue + workers
└── frontend/              # React status dashboard
```
