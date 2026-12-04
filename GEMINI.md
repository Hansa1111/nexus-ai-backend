# NexusAI Backend — Architectural Rules & Engineering Standards

This document defines the mandatory architectural rules, coding conventions, and security standards for the NexusAI backend (`backend/`). All future features, refactors, and automated agent tasks must strictly adhere to these standards.

---

## 1. Tech Stack & Runtime Versions

- **Runtime:** Node.js + TypeScript (`strict: true`, `rootDir: "./src"`, `outDir: "./dist"`)
- **HTTP Framework:** Express 5 (`express`)
- **Database & ORM:** PostgreSQL + Prisma 7 (`@prisma/client`, `prisma`, `@prisma/adapter-pg`, `pg`) configured via `prisma.config.ts` and `prisma/schema.prisma`
- **Real-Time:** Socket.io (`socket.io`) with JWT handshake authentication and workspace-scoped rooms
- **Validation:** Zod v4 (`zod`) for environment variables and HTTP request validation
- **AI Engine:** Google GenAI SDK (`@google/genai`)
- **Security:** `helmet`, `cors`, `express-rate-limit`, `jsonwebtoken`, `bcryptjs`

---

## 2. Modular Folder Architecture

```text
backend/
├── prisma/
│   └── schema.prisma           # Single source of truth for PostgreSQL schema
├── prisma.config.ts            # Prisma 7 CLI & datasource configuration
├── src/
│   ├── config/                 # Singletons & fail-fast env validation (env, prisma, gemini)
│   ├── middlewares/            # Cross-cutting Express middlewares (auth, RBAC, validate, rateLimit, errorHandler)
│   ├── modules/                # Feature-sliced domain modules
│   │   ├── auth/
│   │   ├── workspaces/
│   │   ├── boards/
│   │   ├── tasks/
│   │   ├── ai-copilot/
│   │   ├── analytics/
│   │   └── index.ts            # Root /api router aggregator
│   ├── sockets/                # Socket.io server setup, room auth, and typed event constants
│   ├── types/                  # Ambient Express Request augmentation
│   ├── utils/                  # AppError, asyncHandler, JWT helpers
│   ├── app.ts                  # Pure Express application factory (testable without binding a port)
│   └── server.ts               # HTTP server bootstrap, Socket.io attachment, graceful shutdown
├── .env.example                # Required environment variables template
├── nodemon.json                # Dev watcher config (ts-node --files)
├── tsconfig.json               # Strict TypeScript compiler config
└── GEMINI.md                   # This architectural ruleset
```

---

## 3. Feature Module Conventions (`src/modules/<domain>/`)

Every feature module must follow a strict layered architecture with clear separation of concerns:

```text
src/modules/<feature>/
├── <feature>.schema.ts         # Zod schemas & inferred input DTO types
├── <feature>.service.ts        # Business logic, Prisma queries/transactions, Socket.io emissions
├── <feature>.controller.ts     # Thin HTTP adapters wrapped in asyncHandler()
└── <feature>.routes.ts         # Express Router applying auth, RBAC, rate limits, and validate()
```

### Layer Rules
1. **Routes** only wire middlewares (`authenticate`, `requireWorkspaceRole`, `validate`, rate limiters) to controller handlers. Never put business logic or Prisma calls in route files.
2. **Controllers** extract validated inputs, call the service layer, and return standardized JSON responses (`{ success: true, data: ... }`). Always wrap async controllers with `asyncHandler(...)`.
3. **Services** own all domain logic, Prisma calls, multi-step transactions (`prisma.$transaction`), `ActivityLog` creation, and `emitToWorkspace(...)` broadcasts. Services must be HTTP-agnostic (never accept `req` or `res`) and throw `AppError` instances on domain errors.
4. **Schemas** validate every incoming `body`, `params`, and `query` using Zod. Never trust raw `req.body`, `req.params`, or `req.query`.

---

## 4. Coding & TypeScript Conventions

- **Strict TypeScript:** Zero `any` types unless explicitly justified and narrowed immediately. Prefer `unknown` with runtime guards (Zod or type predicates).
- **Express 5 `req.query` Rule:** In Express 5, `req.query` is a read-only getter. The `validate()` middleware writes parsed `body` to `req.body` and exposes all parsed parts (`body`, `params`, `query`) on `req.validated`. Read parsed query/param values from `req.validated` rather than mutating `req.query`.
- **Consistent API Responses:**
  - Success: `{ success: true, data: <payload>, meta?: <pagination/extra> }`
  - Error: `{ success: false, error: { code: string, message: string, details?: unknown } }`
- **Error Handling:** Always throw `AppError` factory methods (`AppError.badRequest`, `AppError.unauthorized`, `AppError.forbidden`, `AppError.notFound`, `AppError.conflict`) for expected operational errors. Never swallow errors or send raw `res.status(500).json(err)` inside controllers.
- **Configuration:** Never read `process.env` directly outside `src/config/env.ts` and `prisma.config.ts`. Always import typed constants from `src/config/env`.
- **Singletons:** Always import `prisma` from `src/config/prisma` and `geminiClient` from `src/config/gemini`. Never instantiate `new PrismaClient()` or `new GoogleGenAI()` inside feature modules.

---

## 5. Database & Prisma Standards

- **Schema Integrity:** All relational models must declare explicit `onDelete` behavior (`Cascade` for owned children, `SetNull` for optional references like `Task.assignee` and `Task.blockedByTask`).
- **Indexing:** Every foreign key and frequent sort/filter column (e.g., `(boardId, order)`, `(columnId, order)`, `(workspaceId, createdAt DESC)`) must be indexed.
- **No N+1 Queries:** Use Prisma `include`/`select` or batched queries instead of querying inside loops.
- **Atomic Writes:** Use `prisma.$transaction(...)` whenever an operation modifies multiple records (e.g., creating a workspace + initial `ADMIN` membership, moving/reordering tasks, or logging activity alongside a mutation).
- **Projection Hygiene:** Never return `User.passwordHash` in any query or API response. Always use explicit `select` blocks when querying `User` records outside credential verification.
- **Migrations:** Never run destructive migrations in production without explicit review. Run `npm run prisma:generate` after any edit to `prisma/schema.prisma`.

---

## 6. Security Standards

- **Authentication:**
  - Hash passwords with `bcryptjs` using a cost factor of at least `12`.
  - Sign JWTs via `signAccessToken` and verify via `verifyAccessToken` (`src/utils/jwt.ts`).
  - Protect all non-public routes with `authenticate`.
- **Authorization (RBAC & Tenant Isolation):**
  - Never trust client-supplied `userId` — always use `req.user.id`.
  - Enforce workspace membership and role checks (`ADMIN`, `MANAGER`, `MEMBER`) via `requireWorkspaceRole(...)` or service-level ownership/membership verification on every workspace, board, column, task, AI, and analytics resource.
  - Prevent IDOR: when operating on a `boardId`, `columnId`, or `taskId`, always verify the resource belongs to a workspace where `req.user.id` holds an authorized `WorkspaceMember` record.
- **HTTP Hardening:**
  - Keep `helmet()`, strict `cors({ origin: env.CLIENT_URL, credentials: true })`, and JSON body size limits (`1mb`) enabled in `src/app.ts`.
  - Apply `apiRateLimiter` globally on `/api`, `authRateLimiter` on `/api/auth`, and `aiRateLimiter` on `/api/ai-copilot`.
- **Secrets:** Never commit `.env` files, API keys, database URLs, or JWT secrets. Keep `.env.example` updated whenever a new env var is added to `src/config/env.ts`.

---

## 7. Real-Time Socket.io Standards

- All Socket.io connections must pass JWT verification in `io.use(...)`.
- Before joining any `workspace:<workspaceId>` room, verify `WorkspaceMember` existence in Prisma.
- Emit real-time updates only through `emitToWorkspace(workspaceId, SOCKET_EVENTS.<EVENT>, payload)` using centralized event names from `src/sockets/events.ts`.
- Never broadcast workspace data globally with `io.emit(...)`.

---

## 8. Gemini AI Copilot Standards

- Route all LLM calls through `src/config/gemini.ts` (`geminiClient` and `GEMINI_MODEL`).
- Protect all AI endpoints with both `authenticate` and `aiRateLimiter`, and enforce workspace membership before invoking Gemini.
- Treat all user-supplied prompts and task descriptions as untrusted data; validate structured JSON output from Gemini with Zod before writing `isAiGenerated: true` tasks to PostgreSQL.
- Guard against timeouts and upstream Gemini API failures gracefully, mapping them to clean `AppError` responses without leaking internal keys or stack traces.

