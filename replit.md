# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Structure

```text
artifacts-monorepo/
├── artifacts/              # Deployable applications
│   └── api-server/         # Express API server
├── lib/                    # Shared libraries
│   ├── api-spec/           # OpenAPI spec + Orval codegen config
│   ├── api-client-react/   # Generated React Query hooks
│   ├── api-zod/            # Generated Zod schemas from OpenAPI
│   └── db/                 # Drizzle ORM schema + DB connection
├── scripts/                # Utility scripts (single workspace package)
│   └── src/                # Individual .ts scripts, run via `pnpm --filter @workspace/scripts run <script>`
├── pnpm-workspace.yaml     # pnpm workspace (artifacts/*, lib/*, lib/integrations/*, scripts)
├── tsconfig.base.json      # Shared TS options (composite, bundler resolution, es2022)
├── tsconfig.json           # Root TS project references
└── package.json            # Root package with hoisted devDeps
```

## TypeScript & Composite Projects

Every package extends `tsconfig.base.json` which sets `composite: true`. The root `tsconfig.json` lists all packages as project references. This means:

- **Always typecheck from the root** — run `pnpm run typecheck` (which runs `tsc --build --emitDeclarationOnly`). This builds the full dependency graph so that cross-package imports resolve correctly. Running `tsc` inside a single package will fail if its dependencies haven't been built yet.
- **`emitDeclarationOnly`** — we only emit `.d.ts` files during typecheck; actual JS bundling is handled by esbuild/tsx/vite...etc, not `tsc`.
- **Project references** — when package A depends on package B, A's `tsconfig.json` must list B in its `references` array. `tsc --build` uses this to determine build order and skip up-to-date packages.

## Root Scripts

- `pnpm run build` — runs `typecheck` first, then recursively runs `build` in all packages that define it
- `pnpm run typecheck` — runs `tsc --build --emitDeclarationOnly` using project references

## Packages

### `artifacts/api-server` (`@workspace/api-server`)

Express 5 API server. Routes live in `src/routes/` and use `@workspace/api-zod` for request and response validation and `@workspace/db` for persistence.

- Entry: `src/index.ts` — reads `PORT`, starts Express
- App setup: `src/app.ts` — mounts CORS, JSON/urlencoded parsing, routes at `/api`
- Routes: `src/routes/index.ts` mounts sub-routers; `src/routes/health.ts` exposes `GET /health` (full path: `/api/health`)
- Depends on: `@workspace/db`, `@workspace/api-zod`
- `pnpm --filter @workspace/api-server run dev` — run the dev server
- `pnpm --filter @workspace/api-server run build` — production esbuild bundle (`dist/index.cjs`)
- Build bundles an allowlist of deps (express, cors, pg, drizzle-orm, zod, etc.) and externalizes the rest

### `lib/db` (`@workspace/db`)

Database layer using Drizzle ORM with PostgreSQL. Exports a Drizzle client instance and schema models.

- `src/index.ts` — creates a `Pool` + Drizzle instance, exports schema
- `src/schema/index.ts` — barrel re-export of all models
- `src/schema/<modelname>.ts` — table definitions with `drizzle-zod` insert schemas (no models definitions exist right now)
- `drizzle.config.ts` — Drizzle Kit config (requires `DATABASE_URL`, automatically provided by Replit)
- Exports: `.` (pool, db, schema), `./schema` (schema only)

Production migrations are handled by Replit when publishing. In development, we just use `pnpm --filter @workspace/db run push`, and we fallback to `pnpm --filter @workspace/db run push-force`.

### `lib/api-spec` (`@workspace/api-spec`)

Owns the OpenAPI 3.1 spec (`openapi.yaml`) and the Orval config (`orval.config.ts`). Running codegen produces output into two sibling packages:

1. `lib/api-client-react/src/generated/` — React Query hooks + fetch client
2. `lib/api-zod/src/generated/` — Zod schemas

Run codegen: `pnpm --filter @workspace/api-spec run codegen`

### `lib/api-zod` (`@workspace/api-zod`)

Generated Zod schemas from the OpenAPI spec (e.g. `HealthCheckResponse`). Used by `api-server` for response validation.

### `lib/api-client-react` (`@workspace/api-client-react`)

Generated React Query hooks and fetch client from the OpenAPI spec (e.g. `useHealthCheck`, `healthCheck`).

### `lib/object-storage-web` (`@workspace/object-storage-web`)

Browser upload hook (`useUpload`) used by the admin panel. The hook:
1. POSTs metadata to `POST /api/storage/uploads/request-url` to get an `{ uploadURL, objectPath }`
2. PUTs the raw file binary to `uploadURL` (a relative `/api/storage/uploads/direct/<uuid>` path)
3. Calls `onSuccess({ objectPath })` — callers build the serve URL as `/api/storage${objectPath}`

**Storage backend:** Files are stored on the API server's local filesystem at `artifacts/api-server/data/` (gitignored). The GCS/Replit object storage sidecar presigned-URL approach is NOT used — the sidecar's signing and token endpoints return 401 in this environment. The local filesystem approach is reliable for development and Replit deployments (files persist within the container's lifecycle). If persistence across container restarts becomes important, uploaded files will need to be re-uploaded after deployment.

### `scripts` (`@workspace/scripts`)

Utility scripts package. Each script is a `.ts` file in `src/` with a corresponding npm script in `package.json`. Run scripts via `pnpm --filter @workspace/scripts run <script>`. Scripts can import any workspace package (e.g., `@workspace/db`) by adding it as a dependency in `scripts/package.json`.

## Squarespace Embed Code

There are two embed approaches. **Option A (JS Widget)** is preferred — it renders directly in the page DOM with no iframe, which works on corporate devices that block iframes. **Option B (iframe)** is a fallback.

### Option A: JavaScript Widget (No iframe — PREFERRED)

The app builds a standalone `embed.js` served at `/embed.js` on the deployed domain.

```html
<div data-hr-agenda></div>
<script src="https://agenda.hranalyticssummit.com/embed.js"></script>
```

**How it works:**
- The script finds `[data-hr-agenda]`, creates an inner `<div id="hr-agenda-root">` inside it, and mounts the React agenda there.
- **No Shadow DOM** — uses scoped CSS instead (all rules prefixed with `#hr-agenda-root`), proven working in Squarespace.
- **CSS conflict handling (Squarespace-safe):**
  - `src/embed.css` uses `@import "tailwindcss/utilities" important` — utilities only (no preflight/theme layer), all with `!important` so they beat Squarespace overrides.
  - `@theme inline` bakes all color/spacing values into the generated CSS (nothing emitted to `:root`).
  - Nuclear border reset: `#hr-agenda-root * { border-width: 0 !important }` kills all Squarespace border injections. Visible borders throughout `AgendaPage` use `outline` (inline style) instead — Squarespace does not touch `outline`.
  - All image dimensions use inline styles with `min/max` constraints. All dividers are `<div>` elements, not CSS borders.
  - `EmbedBaseUrlContext` provides the production base URL so relative image paths (e.g. `/api/storage/objects/...`) are resolved to absolute URLs when embedded on Squarespace.
  - The Figtree font is appended to `document.head` as a `<link>` tag; the scoped CSS is appended as a `<style>` tag.
- All API calls go to `https://agenda.hranalyticssummit.com` (hardcoded via `setBaseUrl` in `src/embed.tsx`).
- Built by `pnpm run build:embed` using `vite.embed.config.ts` (IIFE, `cssCodeSplit: false`, CSS inlined via `?inline`). The main `build` script automatically runs `build:embed` after itself.
- `AgendaPage` accepts `isEmbed?: boolean` (passed as `true` by the embed entry point) to suppress the header and use full-width layout.

**To update the deployed widget:** Publish the app — the new `embed.js` is included automatically in the deployment build.

### Option B: iframe Fallback

Use when the JS widget cannot be used (e.g., environments with restrictive CSP that blocks inline scripts).

The snippet below is ready to paste into Squarespace — it uses the live production URL `agenda.hranalyticssummit.com`. The `?embed=1` param hides the nav header and switches to full-width layout.

```html
<script src="https://cdnjs.cloudflare.com/ajax/libs/iframe-resizer/4.3.9/iframeResizer.min.js"></script>

<div id="agenda-embed-wrapper" style="width:100%;">
  <iframe
    id="agenda-frame"
    src="https://agenda.hranalyticssummit.com/?embed=1"
    width="100%"
    frameborder="0"
    style="border:none; display:block; min-height:400px; transition: height 0.35s ease;"
    allowtransparency="true"
  ></iframe>
</div>

<script>
(function() {
  var el = document.getElementById('agenda-embed-wrapper');
  if (!el) return;
  var node = el.parentElement;
  while (node) {
    var cls = node.className || '';
    if (cls.indexOf('content-wrapper') !== -1) {
      node.style.maxWidth = '100%';
      node.style.paddingLeft = '0';
      node.style.paddingRight = '0';
    }
    if (cls.indexOf('page-section') !== -1) {
      node.style.paddingLeft = '0';
      node.style.paddingRight = '0';
      break;
    }
    node = node.parentElement;
  }
})();

// heightCalculationMethod: 'lowestElement' allows the iframe to shrink when
// sessions are collapsed (documentElementScroll only grows).
// The app dispatches a single 'resize' event 350ms after each toggle so
// iframeResizer fires once, after the animation, rather than many times during it.
iFrameResize({
  log: false,
  checkOrigin: false,
  heightCalculationMethod: 'lowestElement'
}, '#agenda-frame');
</script>
```

**Requirements on the Replit app side for iframe:**
- `index.html` must include: `<script src="https://cdnjs.cloudflare.com/ajax/libs/iframe-resizer/4.3.9/iframeResizer.contentWindow.min.js"></script>`
- The agenda page must detect `?embed=1` via `new URLSearchParams(window.location.search).get("embed") === "1"` and hide the header + use full-width layout when true.
