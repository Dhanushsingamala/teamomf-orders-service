# Operations

## Health

```
GET /health
```

Returns `200` with the service name, status, package version, process uptime
in seconds and a timestamp:

```json
{
  "service": "teamomf-orders-service",
  "status": "healthy",
  "version": "1.0.0",
  "uptimeSeconds": 42,
  "timestamp": "2026-01-01T00:00:00.000Z"
}
```

!!! note "What this probe does and does not prove"
    The check is a liveness and readiness signal in one: if the process can
    serve the route, it can serve orders, because there are no downstream
    dependencies to be degraded. It does **not** verify any database, since
    there isn't one. If a persistent store is introduced later, this endpoint
    will need to actually check it, and readiness will have to be split from
    liveness.

Suitable for a container liveness/readiness probe as-is.

## Metrics

```
GET /metrics
```

Returns a JSON snapshot. Every value is measured at runtime, so a freshly
started process reports zeros.

| Field | Meaning |
|---|---|
| `uptimeSeconds` | Seconds since the metrics middleware was created |
| `requests.total` | Requests completed since start |
| `requests.byStatusClass` | Counts keyed `2xx`, `4xx`, `5xx` |
| `requests.byRoute` | Counts keyed `METHOD /path`, with ids collapsed to `:id` |
| `orders.total` | Orders currently in the store |
| `orders.byStatus` | Order counts per status |
| `process.uptimeSeconds` | Node process uptime |
| `process.memoryUsageBytes` | `rss`, `heapTotal`, `heapUsed` |
| `process.nodeVersion` | Running Node version |

Route labels are derived from the request path rather than Express's matched
route, because Express unwinds the router before the response `finish` event
when a handler throws -- deriving from the route would have counted the same
endpoint under two different labels depending on whether the request
succeeded. The label keyspace is capped at 50 entries, after which further
labels are bucketed as `other`, so unmatched paths cannot grow it without
bound.

!!! warning "Counters are per-process and not durable"
    Metrics live in memory alongside the orders. They reset on restart and are
    not aggregated across replicas. This is a JSON snapshot, **not** a
    Prometheus exposition format, so it cannot be scraped by Prometheus
    without a translation layer.

## Graceful shutdown

`src/server.js` installs handlers for `SIGTERM` and `SIGINT`. On either
signal the service logs the signal, calls `server.close()` so in-flight
requests can finish, and exits `0` once the server has closed. New connections
are not accepted after the signal.

This makes rolling restarts and `docker stop` / Kubernetes pod termination
clean with respect to in-flight HTTP requests.

!!! danger "Shutdown does not preserve orders"
    Draining connections is not the same as preserving data. Because the store
    is in memory, a graceful shutdown still discards every order. See below.

## The runtime store limitation

### What happens on restart

**Every order is permanently lost.** The store is a JavaScript `Map` in the
process heap. There is no file, no database and no snapshot.

Concretely, after any restart -- deliberate, crash, redeploy or host reboot:

- `GET /orders` returns `{ "items": [], "total": 0, "limit": 20, "offset": 0 }`
- `GET /orders/{id}` returns `404` for every id that previously existed
- `orders.total` and `orders.byStatus` in `/metrics` return to zero
- Request counters reset to zero

This is expected behaviour for the current phase, not a fault. The reasoning
is recorded in [ADR 001](adr/001-orders-service-runtime-store.md).

### Consequences for running it

| Constraint | Detail |
|---|---|
| **Single replica only** | Each process has its own store. Two replicas behind a load balancer would return different orders depending on which one served the request. Do not scale horizontally. |
| **No backup or restore** | There is nothing to back up. |
| **Unbounded memory** | Orders are never evicted or expired, so memory grows with every created order for as long as the process lives. |
| **Not suitable for real customer data** | There is also no authentication on any endpoint, so anyone who can reach the port can read and modify every order. |

### What would need to change

Persistence is confined to `src/store/orderStore.js`. Introducing a database
means replacing that module and keeping its interface (`list`, `get`, `has`,
`save`, `delete`, `countsByStatus`, `size`). Alongside it, three other things
would need attention:

1. `/health` should verify the store is reachable, and readiness should be
   separated from liveness.
2. `requestMetrics` would still be per-process; cross-replica metrics need an
   external aggregator.
3. Concurrent updates to the same order become possible, so `PUT` would need
   optimistic concurrency (an `ETag` / `If-Match`) to avoid lost updates.

## Logging

Logs go to stdout via `console.log` / `console.error`. Startup, shutdown and
unexpected errors are logged; there is no structured logging, log level
configuration or correlation id. Unexpected errors are logged in full
server-side while the client receives only a generic `INTERNAL_ERROR`.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4000` | HTTP listen port |

There is no other configuration. No secrets are required, because the service
has no downstream dependencies and no authentication.
