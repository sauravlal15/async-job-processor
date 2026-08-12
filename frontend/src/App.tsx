import { useEffect, useState } from "react";
import { listJobs, submitJob, type Job, type JobType } from "./api";
import "./App.css";

const POLL_MS = 2000;

function formatTime(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString();
}

function StateBadge({ state }: { state: Job["state"] }) {
  return <span className={`badge badge-${state}`}>{state}</span>;
}

function JobForm({
  onSubmitted,
}: {
  onSubmitted: () => void;
}) {
  const [type, setType] = useState<JobType>("delay");
  const [message, setMessage] = useState("");
  const [seconds, setSeconds] = useState(3);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formOk, setFormOk] = useState<string | null>(null);

  function resetForm() {
    setType("delay");
    setMessage("");
    setSeconds(3);
    setReason("");
    setFormError(null);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setFormOk(null);

    if (!message.trim() && type !== "fail") {
      setFormError("Message is required.");
      return;
    }
    if (type === "delay" && (seconds < 0.5 || seconds > 15)) {
      setFormError("Delay must be between 0.5 and 15 seconds.");
      return;
    }

    const payload: Record<string, unknown> =
      type === "fail"
        ? { reason: reason.trim() || "Simulated failure" }
        : type === "delay"
          ? { message: message.trim(), seconds }
          : { message: message.trim() };

    setSubmitting(true);
    try {
      const created = await submitJob({ type, payload });
      setFormOk(`Queued job ${created.id.slice(0, 8)}…`);
      resetForm();
      onSubmitted();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Submit failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="panel form" onSubmit={onSubmit}>
      <h2>Submit a job</h2>
      <p className="muted">
        Work is accepted immediately and processed by a background worker pool.
      </p>

      <label>
        Job type
        <select
          value={type}
          onChange={(e) => setType(e.target.value as JobType)}
          disabled={submitting}
        >
          <option value="delay">delay — sleep then return message</option>
          <option value="echo">echo — short sleep, echo payload</option>
          <option value="fail">fail — simulate a failed job</option>
        </select>
      </label>

      {type !== "fail" ? (
        <label>
          Message
          <input
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            disabled={submitting}
            placeholder="Enter your message"
          />
        </label>
      ) : (
        <label>
          Failure reason
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={submitting}
            placeholder="Enter failure reason"
          />
        </label>
      )}

      {type === "delay" && (
        <label>
          Seconds ({seconds})
          <input
            type="range"
            min={0.5}
            max={15}
            step={0.5}
            value={seconds}
            onChange={(e) => setSeconds(Number(e.target.value))}
            disabled={submitting}
          />
        </label>
      )}

      {formError && <div className="alert alert-error">{formError}</div>}
      {formOk && <div className="alert alert-ok">{formOk}</div>}

      <button type="submit" disabled={submitting}>
        {submitting ? "Submitting…" : "Enqueue job"}
      </button>
    </form>
  );
}

function JobsTable({
  jobs,
  loading,
  error,
}: {
  jobs: Job[];
  loading: boolean;
  error: string | null;
}) {
  if (loading && jobs.length === 0) {
    return (
      <div className="panel">
        <h2>Jobs</h2>
        <p className="muted">Loading jobs…</p>
      </div>
    );
  }

  if (error && jobs.length === 0) {
    return (
      <div className="panel">
        <h2>Jobs</h2>
        <div className="alert alert-error">{error}</div>
      </div>
    );
  }

  if (jobs.length === 0) {
    return (
      <div className="panel">
        <h2>Jobs</h2>
        <p className="muted empty">No jobs yet — submit one to get started.</p>
      </div>
    );
  }

  return (
    <div className="panel">
      <div className="panel-head">
        <h2>Jobs</h2>
        <span className="muted live">Live · polling every {POLL_MS / 1000}s</span>
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Type</th>
              <th>State</th>
              <th>Submitted</th>
              <th>Result / Error</th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((job) => (
              <tr key={job.id}>
                <td className="mono" title={job.id}>
                  {job.id.slice(0, 8)}…
                </td>
                <td>{job.type}</td>
                <td>
                  <StateBadge state={job.state} />
                </td>
                <td>{formatTime(job.createdAt)}</td>
                <td className="result">
                  {job.state === "failed"
                    ? job.error
                    : job.result
                      ? JSON.stringify(job.result)
                      : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function App() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    try {
      const data = await listJobs();
      setJobs(data.jobs);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load jobs");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="app">
      <header className="hero">
        <p className="eyebrow">IC3 Technical Assessment · Q2</p>
        <h1>Async Job Processor</h1>
        <p className="lede">
          Submit work to a REST API, watch a worker pool process it in the
          background, and track status live.
        </p>
      </header>

      <main className="layout">
        <JobForm onSubmitted={() => void refresh()} />
        <JobsTable jobs={jobs} loading={loading} error={error} />
      </main>
    </div>
  );
}
