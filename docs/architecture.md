# Architecture

## Position in the TEAMOMF platform

The Orders Service is one component of the `teamomf-platform` system. Both the
component and the API it provides are owned by the `developers` group.

```text
                 system: teamomf-platform
                 owner:  group:default/developers
                              │
                              ├── component: teamomf-orders-service  (this service)
                              │        │ providesApis
                              │        ▼
                              └── api:       teamomf-orders-api      (OpenAPI 3.0)
```

The catalog entities are declared in `catalog-info.yaml` at the root of this
repository. The API entity does not carry its own copy of the specification --
it references this repository's `openapi.yaml` through a Backstage `$text:`
placeholder, so the catalog always shows the specification the service
actually ships.

## Responsibility

The service is the single owner of order state and the order lifecycle. It
decides whether an order may be created, edited, advanced to the next status,
or deleted. No other component is permitted to mutate an order.

It deliberately does **not** own customers, products, inventory, pricing rules
or payments. A submitted order carries the customer details and line item
prices with it; the service validates their shape and arithmetic but does not
look them up anywhere.

## Runtime shape

A single Express 5 application, one process, no external dependencies at
runtime.

```text
HTTP request
    │
    ▼
requestMetrics ──────────► counters (in memory)
    │
    ▼
express.json (256 kb limit)
    │
    ├──► /health          ┐
    ├──► /metrics         ├─ src/routes/system.js
    ├──► /openapi.yaml    ┘
    │
    └──► /orders/*  ─────── src/routes/orders.js
                                │
                                ├─ src/validation/orderValidation.js
                                ├─ src/domain/  (order, orderStatus, money)
                                └─ src/store/orderStore.js   (Map, in memory)
    │
    ▼
notFoundHandler → errorHandler → JSON error envelope
```

### Module layout

| Path | Responsibility |
|---|---|
| `src/server.js` | Process entry point, port binding, graceful shutdown |
| `src/app.js` | Builds the Express app; exported separately so tests can mount it on an ephemeral port |
| `src/routes/orders.js` | HTTP handling for the order resource |
| `src/routes/system.js` | Health, metrics and the OpenAPI document |
| `src/validation/orderValidation.js` | Request validation, independent of Express |
| `src/domain/order.js` | Builds and updates order objects |
| `src/domain/orderStatus.js` | The status set and the allowed transitions between them |
| `src/domain/money.js` | Exact monetary arithmetic |
| `src/store/orderStore.js` | The in-memory runtime store |
| `src/middleware/errorHandler.js` | Maps errors onto the JSON error envelope |
| `src/middleware/requestMetrics.js` | Request counters |
| `src/errors/ApiError.js` | The only error type described to clients |

Validation is separated from routing so it can be reasoned about and tested
without HTTP, and the domain layer is pure -- `applyUpdate` returns a new
order object rather than mutating one, leaving persistence to the caller.

## The runtime store

`src/store/orderStore.js` wraps a JavaScript `Map` keyed by order id. It is
the service's live application data, not seed or sample data: it starts empty
on every boot and only ever contains orders a client actually created.

Everything that touches persistence is confined to that one module, so
introducing a database means replacing it and nothing else.

!!! warning "This is not the intended production architecture"
    The store is a deliberate, temporary choice for the current development
    phase. It is not durable, not shared between processes, and not safe to
    run more than one replica against. See
    [ADR 001](adr/001-orders-service-runtime-store.md).

## Monetary amounts

Order totals are summed in integer minor units (cents) and converted back to a
decimal only at the end. Summing prices as floating point directly produces
results such as `3 × 19.99 + 5.01 = 64.98000000000001`, which is not an
acceptable order total. `src/domain/money.js` exists solely to avoid that, and
a test pins the behaviour.

Currency is a 3-letter ISO 4217 code. It is accepted in either case on input
and normalised to uppercase before storage.

## The API contract

`openapi.yaml` is checked into this repository, served live at
`GET /openapi.yaml`, and referenced by the Backstage API entity. It is
maintained alongside the implementation rather than generated from it, so a
change to a route is expected to change the specification in the same commit.

## Current limitations

- No persistence; all orders are lost on restart
- Single process only; the store and the request counters are per-process
- No authentication or authorization on any endpoint
- No rate limiting
- `openapi.yaml` declares only `http://localhost:4000` as a server, because
  the service is not yet deployed anywhere else
- Metrics are a JSON snapshot, not a Prometheus exposition format
