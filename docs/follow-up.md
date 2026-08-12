# Interview Follow-Up Guide

This file contains likely follow-up questions for your DigitalOcean interview, grouped by frontend, backend, deployment, and concurrency/Golang topics. It also includes concise answers you can use during the interview.

## Frontend Round (45 min)

### 1. How does the dashboard update job status?
- The UI polls `GET /api/jobs` every 2 seconds.
- It stores jobs in component state and refreshes the table on each poll.
- Polling is simple, reliable through proxies, and avoids the extra complexity of websockets/SSE for this assessment.

### 2. Why did you choose polling instead of WebSockets or SSE?
- Polling is easiest to implement and debug in a short assessment.
- It works well for a small dashboard with a moderate refresh interval.
- It avoids connection lifetime, reconnect, and proxy issues.
- For production, I could upgrade to SSE or WebSockets if lower latency were required.

### 3. How do you handle loading, error, and empty states?
- The UI uses local state: `loading`, `error`, and `jobs`.
- When `loading` is true and there are no jobs, it shows a loading message.
- If the fetch fails and there are no jobs, it shows an error alert.
- If the job list is empty, it shows a friendly empty-state message.

### 4. What validations are done on the frontend?
- The form validates required fields before submission.
- For `delay` jobs, it checks that seconds are within the allowed range.
- For the `fail` job type, it validates the provided failure reason.
- This prevents invalid input reaching the API and improves UX.

### 5. How would you improve the frontend if you had more time?
- Add optimistic UI updates so jobs appear immediately after submit.
- Use React Query or SWR to manage caching and polling more declaratively.
- Add filtering/sorting for jobs by state, time, or type.
- Add better accessibility and keyboard navigation.
- Replace polling with SSE/WebSockets for real-time updates.

### 6. Why React + Vite?
- React is a strong fit for component-driven dashboards.
- Vite provides fast development startup and hot module reloading.
- TypeScript adds type safety and reduces runtime bugs.

## Backend Round (45 min)

### 1. How does job submission work?
- `POST /api/jobs` validates the request body.
- The backend creates a new job record with state `queued` and timestamps.
- The job ID is enqueued in the async queue.
- The API returns immediately with the job ID and queued state.

### 2. What does the worker pool do?
- A fixed number of workers run concurrently.
- Each worker dequeues the next job ID and updates job state to `running`.
- It executes the simulated work based on type (`delay`, `echo`, `fail`).
- On completion, it updates the job to `completed` or `failed`.

### 3. How is concurrency controlled?
- The `JobStore` uses a mutex to protect read/write operations.
- The queue is the handoff point between HTTP requests and workers.
- Only the queue consumer (workers) pulls jobs, so there is no race when dequeuing.
- This avoids concurrent write conflicts on job state.

### 4. Why keep the store in-memory?
- In-memory storage is sufficient for assessment/demo scope.
- It keeps the implementation simple and focused on async flow.
- For production, it can be replaced with Redis, PostgreSQL, or another durable store.

### 5. What are potential backend limitations?
- The in-memory store is not persistent across restarts.
- The worker pool and queue are local to a single process.
- High load would require a distributed queue and external datastore.
- There is no authentication or authorization in the current API.

### 6. How would you scale this backend?
- Extract the queue to a distributed broker like Redis or RabbitMQ.
- Use a shared datastore for job state (Postgres, Redis, or DynamoDB).
- Run multiple worker instances behind a load balancer.
- Add health checks, logging, and metrics.

## Deployment / DigitalOcean Questions

### 1. How would you deploy this app on DigitalOcean?
- Use App Platform for a managed deployment from GitHub.
- Configure one service for the backend and one for the frontend.
- Set the backend port to `3001` and expose it if needed.
- Build the frontend with `npm run build` and serve it as static files or via `vite preview`.

### 2. How can you make the app accessible from a browser?
- Ensure the frontend service is publicly exposed.
- Forward or open the frontend port (`5173`) if running locally in a remote environment.
- For production, use a domain and HTTPS.

### 3. What should you do if the site is unreachable?
- Check that the service is listening on the expected port.
- Verify port forwarding or firewall rules.
- Confirm the container or VM network binds to `0.0.0.0`, not `127.0.0.1` only.
- Use `curl` from the host or local machine to validate reachability.

### 4. What is the right way to run this in production?
- Build the frontend and serve static assets instead of Vite dev server.
- Use a process manager like `pm2` or `systemd` for the backend.
- Use a reverse proxy such as Nginx to route traffic and handle HTTPS.
- Store secrets and configuration in environment variables.

### 5. How would you deploy on a DigitalOcean Droplet?
- Create a Droplet and install Node.js.
- Clone the GitHub repo.
- Install dependencies in `backend` and `frontend`.
- Build the frontend and run the backend.
- Open firewall ports for the services.

## Golang / Concurrency Follow-Up

Even though this project is TypeScript, the underlying concurrency concepts map well to Go.

### 1. What is a goroutine?
- A goroutine is a lightweight thread managed by the Go runtime.
- It is created with the `go` keyword.
- Goroutines are cheap and can be used to run many concurrent tasks.

### 2. How do goroutines differ from OS threads?
- Goroutines are multiplexed onto OS threads by the Go runtime.
- They use much less memory than OS threads.
- The runtime schedules goroutines automatically.

### 3. How do you coordinate goroutines?
- Use channels for safe communication and synchronization.
- Use `sync.Mutex` to protect shared state when necessary.
- Use `sync.WaitGroup` to wait for multiple goroutines to finish.

### 4. What is a channel?
- A channel is a typed conduit for sending and receiving values.
- It can be used to pass data between goroutines safely.
- Example:
  ```go
  ch := make(chan int)
  go func() { ch <- 42 }()
  value := <-ch
  ```

### 5. How would you implement a worker pool in Go?
- Create a buffered channel for jobs.
- Spawn N worker goroutines.
- Each worker receives jobs from the channel and processes them.
- Close the channel when no more jobs are incoming.

### 6. How do you avoid race conditions in Go?
- Prefer channels for communication instead of shared memory.
- Use `sync.Mutex` when you must share state.
- Run `go test -race` to detect race conditions.

### 7. What are common concurrency control primitives in Go?
- `sync.Mutex` and `sync.RWMutex`
- `sync.WaitGroup`
- `sync.Once`
- `context.Context` for cancellation and deadlines
- Channels for communication and coordination

### 8. What is the difference between buffered and unbuffered channels?
- Unbuffered channels synchronize sender and receiver immediately.
- Buffered channels can hold a limited number of values.
- Buffered channels can decouple producer and consumer timing.

### 9. How would you handle job cancellation or timeout in Go?
- Use `context.WithTimeout` or `context.WithCancel`.
- Pass the context into worker functions.
- Check `ctx.Done()` in long-running work and stop gracefully.

### 10. How do you safely share a map between goroutines?
- Use `sync.RWMutex` to protect reads/writes.
- Or use `sync.Map` for concurrent map access.
- Avoid unsynchronized map access, as it can panic.

## Suggested Answers for the Interview

### Why does `EADDRINUSE` happen?
- It means another process is already listening on port `3001`.
- In this case, a previous backend process was still running.
- The fix is to stop the old process or use a different port.

### Why was `curl` failing even though the app was running?
- Because the service was bound inside the container or remote environment.
- The browser or host had not forwarded the port to localhost.
- The fix is to use `--host 0.0.0.0` and forward ports or deploy externally.

### What would you say if asked about this project on the spot?
- "This is an async job processor with a worker pool and a React dashboard."
- "The backend queues jobs, returns immediately, and workers process them asynchronously."
- "The frontend polls the API for live job status and supports delay/echo/fail job types."
- "The main challenge is managing concurrency safely and separating user requests from background work."

## Practical notes for DigitalOcean interviews

- Be ready to explain why you chose a simple polling architecture for the dashboard.
- Be ready to justify the in-memory job store as an assessment starting point.
- Demonstrate awareness of what would change in production:
  - persistent datastore
  - distributed queue
  - proper deployment pipeline
  - reverse proxy and HTTPS
- If asked about Go, emphasize concurrency safety, goroutines, channels, mutexes, and worker pools.

---

*File created to help with interview preparation and follow-up questions based on this project.*
