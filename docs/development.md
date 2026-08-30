# Development

## Requirements

- **Node.js 22 or newer.** Declared as `"engines": { "node": ">=22" }` in
  `package.json`. The service relies on Node 22 built-ins -- `crypto.randomUUID()`,
  the `node:test` runner, `node --watch` and global `fetch` -- which is why
  there is no UUID library, test framework or file watcher in the dependency
  list.
- No database, message broker or other external service is needed to run or
  test this service.

## Setup

```bash
git clone https://github.com/Dhanushsingamala/teamomf-orders-service.git
cd teamomf-orders-service
npm install
```

`express` is the only runtime dependency.

## Running

```bash
npm start          # http://localhost:4000
npm run dev        # same, restarting on file changes (node --watch)
```

Override the port with the `PORT` environment variable:

```bash
PORT=4500 npm start
```

Confirm it is up:

```bash
curl -s http://localhost:4000/health
```

## Testing

```bash
npm test
```

The suite uses Node's built-in `node:test` runner and `node:assert/strict`.
There is no Jest, Mocha or supertest dependency: each test starts the real
Express app on an ephemeral port via `createApp().listen(0)` and drives it with
global `fetch`, so the tests exercise real HTTP against the real routes.

Tests cover order creation and the computed total, the full status lifecycle,
every rejected transition, validation of each field, the 400-versus-404
distinction on ids, filtering and pagination, the error envelope, that no
stack trace ever appears in a response, and that `/openapi.yaml` is served.

To run a single test by name:

```bash
node --test --test-name-pattern "lifecycle" "test/**/*.test.js"
```

## Project layout

```text
src/
  app.js                      Express app factory
  server.js                   Process entry point and graceful shutdown
  domain/     order.js, orderStatus.js, money.js
  store/      orderStore.js   In-memory runtime store
  validation/ orderValidation.js
  routes/     orders.js, system.js
  middleware/ errorHandler.js, requestMetrics.js
  errors/     ApiError.js
openapi.yaml                  API contract
docs/                         This documentation
mkdocs.yml                    TechDocs configuration
catalog-info.yaml             Backstage catalog entities
test/                         API tests
```

`app.js` is kept separate from `server.js` precisely so tests can mount the
application without binding a fixed port or installing signal handlers.

## Making a change

A few conventions worth knowing:

- **Changing a route means changing `openapi.yaml` in the same commit.** The
  specification is hand-maintained and the Backstage API entity reads it
  straight from this repository, so drift is immediately visible.
- **Validation belongs in `src/validation/`,** not in route handlers. Handlers
  call a validator and translate the result into an `ApiError`.
- **Only throw `ApiError`** for anything a client should see. Any other thrown
  value is treated as an internal fault and becomes a generic `500`.
- **Express 5 forwards rejected promises** to the error handler automatically,
  so handlers need no `try`/`catch` wrapper.
- **Add a test for the failure case,** not just the happy path. Most of the
  behaviour in this service is about correctly refusing invalid requests.

## Continuous integration

Every push to `master` and every pull request runs
[`.github/workflows/ci.yml`](https://github.com/Dhanushsingamala/teamomf-orders-service/blob/master/.github/workflows/ci.yml).
The run is visible on the **GitHub Actions** tab of this component in
Backstage.

| Job | What it does |
|---|---|
| **Test** | `npm ci`, `npm test`, then boots the real entry point and checks `/health` and `/openapi.yaml` respond |
| **Validate OpenAPI** | Lints `openapi.yaml` with Redocly (pinned version) |
| **Build TechDocs** | `mkdocs build --strict` with the same `mkdocs-techdocs-core` version used locally |
| **Publish container image** | Builds the `Dockerfile` and pushes to GHCR. Runs only on `master`, only after the other three jobs pass |

The three verification jobs run in parallel; publishing depends on all of them.
Pull requests never publish an image.

Run the same checks locally before pushing:

```bash
npm test
npx --yes @redocly/cli@2.49.0 lint openapi.yaml
mkdocs build --strict
```

## Container image

`master` publishes to
`ghcr.io/dhanushsingamala/teamomf-orders-service`, tagged `latest` and with
the full commit SHA.

```bash
docker run --rm -p 4000:4000 ghcr.io/dhanushsingamala/teamomf-orders-service:latest
```

The image runs as the non-root `node` user and carries a `HEALTHCHECK` that
polls `/health`. Only production dependencies, `src/` and `openapi.yaml` are
included -- tests and documentation are excluded via `.dockerignore`.

!!! warning "The image is still stateless"
    Publishing an image is not a deployment, and it does not change the
    runtime behaviour described in
    [ADR 001](adr/001-orders-service-runtime-store.md). A container started
    from this image holds its orders in memory and loses them when it stops.

## Documentation

This documentation is built with MkDocs and published through Backstage
TechDocs. To preview it locally you need the same MkDocs setup Backstage uses:

```bash
python3 -m venv ~/.venvs/techdocs
~/.venvs/techdocs/bin/python -m pip install mkdocs-techdocs-core
~/.venvs/techdocs/bin/mkdocs serve      # http://localhost:8000
```

`mkdocs build --strict` from the repository root is the same command Backstage
runs, so if it passes locally, TechDocs will build it.
