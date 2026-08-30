# TEAMOMF Orders Service

Order management service for the TEAMOMF platform. It owns the lifecycle of a
customer order, from creation through to delivery or cancellation.

The service is a Node.js 22 application built on Express 5, exposing a REST
API over HTTP. It is registered in the TEAMOMF software catalog as the
component `teamomf-orders-service` and provides the API `teamomf-orders-api`.

## What this service does

- Accepts new orders, validating the customer, line items and currency
- Computes line totals and the order total from the submitted items
- Enforces a controlled order status lifecycle
- Serves the order collection with filtering and pagination
- Publishes its own OpenAPI 3.0 specification and runtime metrics

## What this service does not do

!!! warning "Orders do not survive a restart"
    Orders are held in an **in-memory runtime store**. There is no database.
    Every order created through the API is lost when the process stops.
    See [ADR 001](adr/001-orders-service-runtime-store.md) for why, and
    [Operations](operations.md) for what this means day to day.

The service also has no authentication, no authorization, no payment
processing, no inventory checks and no outbound notifications. None of these
are implemented.

## Where to go next

| Page | Contents |
|---|---|
| [Architecture](architecture.md) | How the service is put together and where it sits in TEAMOMF |
| [API](api.md) | Endpoints, validation, lifecycle and error handling |
| [Development](development.md) | Running and testing the service locally |
| [Operations](operations.md) | Health, metrics, shutdown and current limitations |
| [ADR 001](adr/001-orders-service-runtime-store.md) | Why the store is in memory for now |

The machine-readable contract lives in
[`openapi.yaml`](https://github.com/Dhanushsingamala/teamomf-orders-service/blob/master/openapi.yaml)
and is served by the running service at `GET /openapi.yaml`.
