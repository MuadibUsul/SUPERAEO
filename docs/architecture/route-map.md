# CIP route map

The Next.js App Router owns page and API entry points in `src/app`. Localized routes share the `src/app/[locale]` tree. Supported prefixes are `zh-CN` and `en`. The root URL redirects to `/zh-CN`.

## Pages

| Surface | Routes | Ownership |
| --- | --- | --- |
| Public site | `/`, `/product`, `/use-cases`, `/pricing` | Pages in `src/app/[locale]`, public navigation in `src/components/layout`, marketing components in `src/components/marketing` |
| Method and publication | `/methodology`, `/benchmarks`, `/benchmarks/sample`, `/case-studies`, `/security`, `/privacy`, `/changelog` | Localized trust pages and the request-time study sample |
| Entry and identity | `/start`, `/login`, `/signup` | Localized pages and components in `src/components/auth` |
| Project selection | `/app`, `/app/projects`, `/app/projects/new` | Customer layout requires a session. `/app` redirects to `/app/projects`. |
| Operator console | `/admin` and `/admin/` followed by `users`, `organizations`, `projects`, `ai-providers`, `models`, `prompts`, `routing`, `queues`, `logs`, `usage`, `audit-logs`, or `system` | Operator layout requires an admin page session. The app and admin share `AppShell`. |
| Public verification | `/verify/:token` | Unlocalized report verification page backed by `src/server/evidence/evidence-service.ts` |
| Visualization harness | `/nebula-lab` | Unlocalized, unlinked inspection page with synthetic data |

Paths in the first five rows are relative to `/:locale`.

Project routes live under `/:locale/app/projects/:projectId`. The index redirects to `/dashboard`. Organize links through `src/components/layout/project-workflow-nav.tsx` and keep desktop and mobile access aligned.

| Project navigation | Route suffixes |
| --- | --- |
| Workspace | `dashboard`, `semantic-nebula`, `opportunities`, `content` (evidence-based drafts, approval, publishing receipts and link checks) |
| Analyze and validate | `runs`, `evidence`, `proof`, `reports` |
| Explore analysis | `semantic-coverage`, `question-territory`, `alerts` |
| Project settings | `settings`, `entity`, `competitors`, `keywords`, `queries` |

Compatibility redirects in `next.config.ts` map `/projects` and `/projects/:path*` to their Chinese equivalents under `/zh-CN/app/projects`.

## API and data boundaries

| Routes | Responsibilities |
| --- | --- |
| `/api/auth/*` | Login, logout, signup, and session lookup |
| `/api/projects`, `/api/projects/:projectId/*` | Project settings, diagnosis, semantic views, evidence and source snapshots, experiments, reports, and share management |
| `/api/billing/checkout`, `/api/billing/paypal/capture`, `/api/billing/webhooks/:provider` | Owner checkout, PayPal capture, and signature-verified payment, refund, and reversal records |
| `/api/probe-runs/*`, `/api/runs/:runId/execute` | Project sampling and run operations |
| `/api/admin/*` | Operator tools with route-level role checks |
| `/api/public/verify/:token`, `/api/public/keys/:kid` | Public signature verification and key lookup |

- Page and API authorization both live at the server boundary. Use `src/server/auth/session.ts` for session and role checks and `src/server/data/projects.ts` for project access. New project reads and writes must scope records to the authorized project.
- Keep reusable domain work under `src/server`. Server-rendered routes can call these services directly. Keep interactive controls, filters, polling, and actions close to the page or shared feature component.
- Evidence and report manifests use `src/server/evidence`. Browsing raw responses, opening source snapshots, and exporting private evidence require project access. Public verification exposes a redacted signed manifest under the report share rules. The signature establishes integrity of the issued manifest. The underlying claims still depend on sample scope and supporting evidence.
- The bilingual homepage is generated at build time with a labeled demo. The public study sample reads the newest overall snapshot of the active project selected by `HOME_FEATURED_PROJECT_ID` at request time through `src/server/semantic-nebula/featured-nebula.ts`. Configure this variable only for a project approved for ongoing public disclosure. The public figure exposes the subject and selected derived labels, classes, and strengths. Private graph interaction and evidence stay in the project workspace.
- `/sitemap.xml` lists the indexable marketing and trust routes with language alternates using the configured public origin. The study sample is marked noindex because its publication can change. The discovery routes never read project data.

When adding a route, use the appropriate tree above, provide both locale labels for localized navigation, and verify links, authorization, and evidence scope. See the [design system](../design-system.md) for visual and browser checks.
