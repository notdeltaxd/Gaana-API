# Gaana API

[![License: AGPL v3 or later](https://img.shields.io/badge/License-AGPL--3.0--or--later-blue.svg)](LICENSE)

Unofficial REST API for Gaana. Rewritten in TypeScript on [Hono](https://hono.dev) to run from a single entry point (`src/index.ts`) on **Bun 1.5+**, **Node 24+**, and **Deno 2.9+**.

- Exhaustive request validation with Zod and an OpenAPI 3.1 document
- Interactive Scalar API reference at `/docs`
- Consistent success/error envelope and stable error codes
- Optional API key auth (Bearer token or `X-API-Key`, constant-time digest comparison)
- Env-configurable in-memory rate limiting, CORS, request/upstream timeouts, and JSON logging
- Gaana stream decryption (AES-128-CBC) with HLS variant parsing
- Multi-runtime Docker images and GHCR publishing
- Vercel serverless deployment through `api/index.ts`

## Requirements

- Bun `>= 1.5.0` (primary runtime and tooling)
- Node `>= 24.0.0` (native TypeScript execution)
- Deno `>= 2.9.0` (native TypeScript execution)
- Docker (optional)
- Vercel CLI (optional, for local Vercel previews and deploys)

## Quick start

```bash
bun install --frozen-lockfile
cp .env.example .env
bun run dev
```

Open <http://localhost:3000/docs> for the API reference, or <http://localhost:3000/health> for the health check.

Bun loads `.env` automatically. Node and Deno read environment variables from the shell (or pass `--env-file=.env` / `--env-file-if-exists=.env`).

### Scripts

| Script                 | Description                                             |
| ---------------------- | ------------------------------------------------------- |
| `bun run start`        | Run with Bun                                            |
| `bun run start:node`   | Run with Node 24+                                       |
| `bun run start:deno`   | Run with Deno 2.9+                                      |
| `bun run dev`          | Bun watch mode                                          |
| `bun run build`        | Compile the standalone AOT binary to `dist/`            |
| `bun run check`        | Type-check with `bun check`                             |
| `bun run lint`         | Lint with `bun lint`                                    |
| `bun run format`       | Format with `bun fmt`                                   |
| `bun run format:check` | Verify formatting                                       |
| `bun run test`         | Unit and contract tests (no network)                    |
| `bun run test:live`    | Live upstream tests against Gaana (`RUN_LIVE_TESTS=1`)  |
| `bun run verify`       | Type-check, lint, format check, and unit/contract tests |

Tooling uses Bun 1.5 built-ins only: `bun check`, `bun lint`, `bun fmt`, and `bun build --compile --aot --minify`. There is no `tsc`, ESLint, Biome, or Prettier setup.

## API

Base path: `/api/v1`. All endpoints are `GET`.

| Endpoint                                                   | Description                                                |
| ---------------------------------------------------------- | ---------------------------------------------------------- |
| `GET /health`                                              | Health, runtime, version, uptime                           |
| `GET /`                                                    | Service metadata and docs links                            |
| `GET /openapi.json`                                        | OpenAPI 3.1 document                                       |
| `GET /docs`                                                | Scalar API reference                                       |
| `GET /api/v1/search?q=&type=&page=&limit=`                 | Search `all`, `songs`, `albums`, `playlists`, or `artists` |
| `GET /api/v1/songs/{id}`                                   | Song detail (`seoKey` or numeric track ID)                 |
| `GET /api/v1/songs/{id}/stream?quality=high\|medium\|auto` | Decrypted HLS manifest URL and parsed variants             |
| `GET /api/v1/albums/{seoKey}`                              | Album detail with tracks                                   |
| `GET /api/v1/albums?language=&page=&limit=`                | Albums by language                                         |
| `GET /api/v1/playlists/{seoKey}`                           | Playlist detail with tracks                                |
| `GET /api/v1/artists/{seoKey}`                             | Artist detail                                              |
| `GET /api/v1/artists/{seoKey}/tracks?page=&limit=`         | Popular tracks for an artist                               |
| `GET /api/v1/trending?language=&limit=`                    | Trending songs                                             |
| `GET /api/v1/charts?page=&limit=`                          | Top charts (playlists)                                     |
| `GET /api/v1/new-releases?language=&page=&limit=`          | Mixed new-release albums and songs                         |
| `GET /api/v1/lyrics?page=&limit=`                          | Songs with lyrics                                          |
| `GET /api/v1/lyrics/{seoKey}`                              | Lyrics detail                                              |

### Response envelope

Success:

```json
{
  "success": true,
  "data": {},
  "meta": { "page": 1, "limit": 50, "total": 4000, "hasMore": true }
}
```

`meta` is present on paginated endpoints. Pagination fields that the upstream does not provide are omitted or `null`.

Error:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request",
    "details": [
      {
        "path": "q",
        "message": "Invalid input: expected string, received undefined"
      }
    ]
  }
}
```

| Error code           | HTTP status | Meaning                                                   |
| -------------------- | ----------- | --------------------------------------------------------- |
| `VALIDATION_ERROR`   | 400         | Invalid query or path parameter                           |
| `UNAUTHORIZED`       | 401         | Missing or invalid API key                                |
| `NOT_FOUND`          | 404         | Route, song, album, playlist, artist, or lyrics not found |
| `STREAM_UNAVAILABLE` | 404         | Requested stream quality is unavailable                   |
| `RATE_LIMITED`       | 429         | Rate limit exceeded                                       |
| `REQUEST_TIMEOUT`    | 504         | Request exceeded `REQUEST_TIMEOUT_MS`                     |
| `UPSTREAM_TIMEOUT`   | 504         | Gaana did not respond within `UPSTREAM_TIMEOUT_MS`        |
| `UPSTREAM_ERROR`     | 502         | Gaana returned an error or invalid payload                |
| `INTERNAL_ERROR`     | 500         | Unexpected server error                                   |

Every response receives an `X-Request-Id` header. A valid incoming `X-Request-Id` is echoed; otherwise a UUID is generated.

## Configuration

| Variable                    | Default                 | Description                                                                                               |
| --------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                  | `development`           | `development`, `test`, or `production`                                                                    |
| `HOST`                      | `0.0.0.0`               | Bind host                                                                                                 |
| `PORT`                      | `3000`                  | Bind port                                                                                                 |
| `API_KEY`                   | empty                   | Comma-separated API keys. When set, `/api/*` requires `Authorization: Bearer <key>` or `X-API-Key: <key>` |
| `CORS_ORIGIN`               | `*`                     | `*` or comma-separated allowed origins                                                                    |
| `LOG_LEVEL`                 | `info`                  | `debug`, `info`, `warn`, `error`, or `silent`                                                             |
| `TRUST_PROXY`               | `false`                 | Use `X-Forwarded-For`/`X-Real-IP` for client IPs; enable only behind a trusted proxy                      |
| `RATE_LIMIT_ENABLED`        | `true`                  | Enable rate limiting on `/api/*`                                                                          |
| `RATE_LIMIT_WINDOW_SECONDS` | `60`                    | Fixed window length                                                                                       |
| `RATE_LIMIT_MAX`            | `120`                   | Max requests per client per window                                                                        |
| `UPSTREAM_TIMEOUT_MS`       | `10000`                 | Gaana request timeout                                                                                     |
| `REQUEST_TIMEOUT_MS`        | `15000`                 | Incoming API request timeout                                                                              |
| `GAANA_DEVICE_ID`           | random UUID per startup | Fixed device UUID sent to Gaana                                                                           |

Empty values in `.env` are treated as unset and fall back to defaults. Invalid values fail fast at startup.

`/health`, `/`, `/openapi.json`, and `/docs` are not rate limited and do not require an API key.

## Runtime notes

- **Bun** uses `Bun.serve` and wires `requestIP` for client IP detection.
- **Node** uses `@hono/node-server` on `node:http`.
- **Deno** uses `Deno.serve`.
- **Vercel** uses the Node.js runtime through the `api/index.ts` web handler and `vercel.json` catch-all rewrite.
- All runtimes run the same `.ts` files through native type stripping or bundling, so the code sticks to erasable TypeScript syntax (`erasableSyntaxOnly`) and explicit `.ts` imports.
- Stream URLs are decrypted on demand and returned directly; audio is not proxied. Gaana-hosted URLs expire (`expiresAt`).
- Gaana's HLS media playlists and segments sit behind Akamai and reject requests without a browser-like `User-Agent` (browsers and HLS players send one automatically; native clients should set one).
- Rate limit state is in-memory per process. For multi-instance deployments, use a single instance or add a shared limiter.

## Vercel

The repository is ready to deploy as a Vercel Function with no build step. `api/index.ts` exports the same Hono app as `src/index.ts`, and `vercel.json` rewrites every path to that handler, so `/health`, `/docs`, and `/api/v1/*` work at the root of the deployment.

Test locally with the Vercel CLI:

```bash
npm i -g vercel
vercel dev --local
```

Deploy with the CLI:

```bash
vercel deploy          # first deployment becomes production; later ones are previews
vercel deploy --prod   # deploy to production
```

CLI deployments do not connect the GitHub repository. Import the repository in the Vercel dashboard only if you want automatic Git deployments. The included `vercel.json` selects the Other framework preset, skips the Bun AOT build, and uses the `bom1` region. Set optional environment variables such as `API_KEY`, `CORS_ORIGIN`, and `TRUST_PROXY=true` in the project settings. `HOST` and `PORT` are not used on Vercel.

Rate limiting on Vercel uses `X-Forwarded-For` when `TRUST_PROXY=true`; without it, requests share the fallback client key. Like other multi-instance deployments, rate limit buckets are per function instance and reset on cold starts, so use `API_KEY` or add a shared limiter if you need stronger protection.

## Docker

Images are built from `docker/Dockerfile.{bun,node,deno}`:

| Runtime | Base image              | Runtime                                                               |
| ------- | ----------------------- | --------------------------------------------------------------------- |
| Bun     | `oven/bun:1.5.0-alpine` | AOT standalone binary built with `bun build --compile --aot --minify` |
| Node    | `node:24-alpine`        | `node src/index.ts`                                                   |
| Deno    | `denoland/deno:2.9.8`   | `deno run --allow-net --allow-env --allow-read src/index.ts`          |

```bash
docker build -f docker/Dockerfile.bun -t gaana-api-bun .
docker run --rm -p 3000:3000 -e API_KEY=secret gaana-api-bun
```

All images run as non-root, listen on `0.0.0.0:3000`, and accept configuration through runtime environment variables.

### GHCR publishing

`.github/workflows/docker.yml` publishes one image, `ghcr.io/notdeltaxd/gaana-api`, with runtime tags:

| Tag                    | Runtime               | Branch |
| ---------------------- | --------------------- | ------ |
| `latest`, `bun`        | Bun (AOT binary)      | `v1`   |
| `node`, `deno`         | Node / Deno           | `v1`   |
| `dev`, `dev-bun`       | Bun (AOT binary)      | `dev`  |
| `dev-node`, `dev-deno` | Node / Deno           | `dev`  |
| `sha-<runtime>-<sha>`  | Corresponding runtime | Both   |

Pull requests build without pushing.

```bash
docker run --rm -p 3000:3000 -e API_KEY=secret ghcr.io/notdeltaxd/gaana-api:latest
docker run --rm -p 3000:3000 -e API_KEY=secret ghcr.io/notdeltaxd/gaana-api:node
```

`.github/workflows/ci.yml` runs `bun run verify`, the AOT build, and a runtime smoke test on Bun, Node 24, and Deno 2.9.

## Testing

```bash
bun run verify       # check, lint, format check, unit/contract tests
bun run test:live    # hit real Gaana endpoints (network required)
```

Unit and contract tests stub the service and never touch the network. Live tests are skipped unless `RUN_LIVE_TESTS=1`.

## Upstream limitations

- Gaana's legacy endpoints (search, album list, new releases, lyrics list) return fixed-size pages and ignore `limit`. `page` maps to the upstream page and `limit` truncates it; use the default `limit=50` for gap-free pagination.
- Gaana's trending endpoint currently returns Hindi tracks for every `language` value.
- Some fields exposed by Gaana are absent for certain legacy item shapes and are returned as `null`.
- This is an unofficial project. Upstream endpoints can change or break without notice.

## License and attribution

Licensed under the [GNU Affero General Public License v3.0 or later](LICENSE) (`AGPL-3.0-or-later`). See `LICENSE` and `NOTICE`.

"Unofficial Gaana API by notdeltaxd — https://github.com/notdeltaxd/Gaana-API"

If you run a modified version as a network service, AGPL section 13 requires you to offer its Corresponding Source to users. This project is not affiliated with, endorsed by, or associated with Gaana. Use responsibly and respect Gaana's Terms of Service.
