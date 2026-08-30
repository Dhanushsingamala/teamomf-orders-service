# ADR 001: Use an in-memory runtime store for the current phase

- **Status:** Accepted, and explicitly temporary
- **Date:** 2026-08-30
- **Applies to:** `teamomf-orders-service`

## Context

The Orders Service is being built as the first real component of the TEAMOMF
platform. The purpose of this phase is to establish a genuine service and the
platform machinery around it: a real REST API, a real OpenAPI specification, a
real catalog entry, real documentation, and later real CI.

The service needs somewhere to keep order state so that the API is genuinely
functional -- `POST` then `GET` has to return the order that was created,
status transitions have to be enforced against real stored state, and totals
have to be recomputed on real updates. A stubbed store that returned canned
responses would make the API fake, which is exactly what this project is
trying to avoid.

At the same time, the environment this runs in has no database, and the
platform work that gives a database meaning -- deployment, configuration
management, migrations, backups, connection secrets -- has not been built yet.

## Decision

Keep order state in an in-memory `Map`, confined to a single module,
`src/store/orderStore.js`.

The store:

- starts empty on every boot and contains only orders a client actually
  created, so it is live application data rather than seed or sample data
- exposes a narrow interface (`list`, `get`, `has`, `save`, `delete`,
  `countsByStatus`, `size`) that a database-backed implementation can satisfy
- is the only module in the service that knows anything about persistence

This is recorded as a decision rather than left implicit precisely because it
is the kind of shortcut that quietly becomes permanent.

## Consequences

### Accepted

- **All orders are lost on restart.** There is no durability of any kind.
- **The service cannot be scaled horizontally.** Two replicas would each hold
  a different set of orders.
- **Memory grows without bound** for the lifetime of the process, since orders
  are never evicted.
- **It is not suitable for real customer data**, compounded by the fact that
  no endpoint is authenticated.

These are documented in [Operations](../operations.md) rather than hidden, so
that nobody deploys this expecting durability.

### Gained

- The API is genuinely functional end to end with zero infrastructure.
- The test suite runs against real HTTP and real state with no database
  fixtures, containers or cleanup, which keeps it fast and hermetic.
- `express` remains the only runtime dependency.
- Platform work -- catalog, API docs, TechDocs, CI -- can proceed against a
  service that behaves correctly, without waiting on database provisioning.

## Alternatives considered

**A file-backed store (JSON or SQLite on disk).** Would survive restarts and
needs little infrastructure. Rejected for now because it produces a false
sense of durability: it is still single-node, still unbacked-up, and would
need to be replaced by a real database anyway. It would add a persistence
format to migrate away from without removing any of the real constraints.

**A real database immediately (PostgreSQL).** The correct end state, and
rejected only on sequencing. It requires provisioning, connection
configuration and secret handling, schema migrations, and integration-test
infrastructure -- none of which exists yet in TEAMOMF. Doing it now would
block the platform work this phase is actually about.

**A stubbed store returning fixed responses.** Rejected outright. It would
make the API and its documentation describe behaviour that does not exist.

## When this should be revisited

This decision should be reversed before any of the following:

- the service is deployed anywhere other than a developer machine
- it handles data anyone would mind losing
- more than one replica is required
- authentication is added, which would imply real users and real data

## Migration path

1. Implement a database-backed store satisfying the existing `OrderStore`
   interface, and swap it in `src/app.js`.
2. Extend `/health` to verify store reachability, and split readiness from
   liveness.
3. Add optimistic concurrency to `PUT /orders/{id}` (`ETag` / `If-Match`),
   which becomes necessary once concurrent writers are possible.
4. Move request metrics to an external aggregator, since per-process counters
   stop being meaningful with multiple replicas.

Only step 1 touches the store module; steps 2 to 4 are the consequences of no
longer being single-process.
