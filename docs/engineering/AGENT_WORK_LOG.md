# Agent work log

Append-only. One entry per task.

## [2026-12-06 15:16 +05:30] Task: edge-case fixes, UI/UX direction lab, retrieval + SecureRAG evals

- **User request / acceptance criteria:**
  1. Go through the repo and fix edge cases.
  2. Fix the UI/UX so it does not read as generic AI-generated UI; show design options to choose from, varying radius and fonts, with good animation.
  3. (Added mid-task) Add evals for SecureRAG (end-to-end answers) and for retrieval, and run them.
- **Starting state:** branch `main`, clean working tree at `50f39ec`. Baseline: `uv run python -m pytest -q` → 34 passed (125 s); tracked `securerag.db` SHA-256 identical before and after the run (`4a41e3e5…`). Frontend `npx tsc -b` → exit 0. No dev servers listening on 5173/8000.
- **Investigation:**
  - Read README, `docs/ADMIN_DOCUMENT_CONTROL.md`, all frontend sources (`App.tsx`, `AdminConsole.tsx`, components, `lib/api.ts`, `types`), backend `main.py`, `api/chat.py`, `api/documents.py`, `auth/*`, `ingestion/manager.py`, `llm/*`, `retrieval/*`.
  - Dumped corpus text via `app.ingestion.loaders` (36 synthetic docs) and read ACL grants from the DB read-only: Finance+HR docs are ROLE-scoped to CEO/CTO/COFOUNDER/FINANCE_HEAD/HR_HEAD; Management/Marketing/Technology docs are DEPARTMENT-scoped; 9 docs are PUBLIC (6 general + 3 marketing).
  - Lessons-learned skill read; relevant rules applied: lab page with 3–5 live variants before building a look; no italic/serif display text; self-hosted fonts; readable API error text (422 lists, non-JSON bodies); SQLite zone-less timestamps are UTC; skip a poll while the previous one runs; never touch the user's dev servers.
- **Edge cases found (by code trace):**
  - Chat: switching identity while a request is in flight appends the previous identity's answer to the new identity's (cleared) conversation.
  - Chat: no auto-scroll to the newest message; failed question text is lost; Enter during IME composition submits; queries over the 4,000-char API limit fail with an unreadable 422.
  - API client: FastAPI 422 `detail` lists and non-JSON bodies become "Request failed with HTTP 4xx"; a down backend shows the raw "Failed to fetch".
  - Admin console: the 2.5 s poll uses a stale closure (selected document never refreshes, policy options refetched every tick), polls overlap when slow, a slow detail response can overwrite a newer selection, and a PENDING document shows "PUBLIC" in the scope select while sending `PENDING` (→ 422).
  - Timestamps: SQLite returns naive UTC datetimes; `new Date()` parses them as local time (5h30m off in IST).
  - Backend: missing Groq keys raise inside `SecureRAGService()` outside the `try`, giving an unhandled 500 without CORS headers (browser shows "Failed to fetch").
- **Plan:** (1) fix the edge cases above with focused tests; (2) add `evals/` with a labelled dataset, offline retrieval eval (hit/recall/MRR + ACL leakage, hybrid vs components) and an end-to-end SecureRAG eval (facts, citations, refusals, leakage), unit-test the metric code, run both; (3) build a design lab page (`frontend/lab.html`, dev-only) with 4 live directions plus radius/font controls, and build only the direction the user picks.
- **Progress 15:35 — edge cases + evals (implemented and verified):**
  - `app/api/chat.py` — service construction moved inside error handling: missing Groq key → 503 JSON with readable detail instead of an unhandled 500 (ERR-001). `tests/test_chat.py` fails before, passes after.
  - `app/llm/prompts.py` — `normalize_citation_markers` turns gpt-oss `【S1】` / `【S1†L3-L5】` and grouped `[S1, S2]` into `[S#]` before sanitising (ERR-002, found by the e2e eval). `tests/test_citations.py`: 3 fail before, 4 pass after.
  - Frontend: `lib/errors.ts` (readable 422 lists, non-JSON bodies, status fallbacks), `lib/api.ts` (network error text, abort support), `lib/format.ts` (zone-less timestamps as UTC), `App.tsx` (abort in-flight question on identity switch/clear, drop stale answers, restore failed draft, auto-scroll, hide empty Sources, sidebar toggle label), `ChatComposer.tsx` (IME-safe Enter, 4,000-char limit + counter), `AdminConsole.tsx` (ref-based poll, no overlapping polls, queued refresh, hidden-tab pause, selection versioning, PENDING scope fix, separate load/action errors, policy completeness check, labels), `index.html` title, `package.json` `test` script. `frontend/tests/lib.test.ts` 8 pass (`npm test`).
  - Evals: `evals/` (dataset of 36 questions / 75 role pairs, independent access table, metrics, retrieval + e2e runners, README with dated results); `tests/test_eval_metrics.py` 12 pass; `.gitignore` ignores `evals/results/`.
- **Checks run (so far):**
  - `uv run python -m pytest tests/test_chat.py` before fix → 1 failed; after → 2 passed.
  - `uv run python -m pytest tests/test_citations.py` before fix → 3 failed; after → 4 passed.
  - `node --test tests/` (frontend) → 8 passed. `npx tsc -b` → OK. `npx oxlint src` → exit 0.
  - `uv run python -m evals.retrieval_eval` → exit 0; hybrid hit@1 0.82, hit@8 1.00, MRR 0.90; 0 leaks; ACL grants match; negative control 34/34.
  - `uv run python -m evals.rag_eval --delay 3` (gpt-oss-20b, 71 model calls, 114,534 tokens) → exit 0; first score 85% correct; scorer bug found (ERR-003), fixed, `--rescore` → 97% correct, 0 leaks, 100% clean refusals.
  - Tracked DB SHA-256 unchanged after every eval run.
- **Progress 16:40 — design lab (built, awaiting the user's pick):**
  - `frontend/lab.html` + `frontend/src/lab/` — dev-only page (`npm run dev`, then `/lab.html`); not a build input, confirmed absent from `vite build` output. Four live directions (Registry, Graphite, Saffron, Operator) over one component set; every colour, font, radius and timing comes from `tokens.css`. Controls: direction or all four side by side, corners (6), type (6), screen (Ask / Documents), start empty or answered, backend online/offline, motion full/reduced, frame desktop/phone/both. Settings persist in the URL.
  - Mock content from the real corpus and demo identities (`lab/data.ts`); answers use facts checked by the eval. Memorable element: the clearance shelf (spines = searchable documents, hatched = locked, cited documents lift).
  - Fonts self-hosted from fontsource woff2 (latin, variable weights) with OFL licences in `src/lab/fonts/`; no runtime requests to Google.
  - Shows UX the current app lacks: list rendering in answers, citation hover ↔ source highlight, honest pending text ("Searching N documents you can read"), offline error with draft restored, pending documents start with no access chosen (approve disabled until chosen), themed delete confirmation naming what is removed, phone layout (rail as drawer, table as cards, inline sources).
- **Checks run (final):**
  - Browser (agent-browser, own Vite on port 5199; ports 5173/8000 untouched): screenshots of all four directions at desktop + 390 px phone, Documents screen, policy drawer, delete dialog, empty state, citation hover, offline error, phone rail drawer, four-up view. Interactions verified: identity listbox by keyboard (Home + Enter, focus returns to trigger), approve flow (Queued → Searchable), delete dialog focuses Cancel, offline restores draft, phone `scrollWidth` 390 = `clientWidth`, overrides apply (pill → 999px, Geist, reduced motion → 1 ms), 0 italic elements, no console errors.
  - Bugs found by screenshot and fixed before reporting: reset selector `.sr-app button` outranked component classes (buttons lost padding/fill) → zero-specificity `:where()`; bracket citations stacked vertically → inline-flex; phone grid column grew to the header's width → `grid-template-columns: minmax(0, 1fr)`; unlayered lab-chrome `.lab button` leaked into the layered preview (weights reset) → scoped to the toolbar.
  - `npx tsc -b` → exit 0. `npx oxlint src` → exit 0. `npm test` → 8 passed. `vite build` to a scratch folder → OK, no lab code in output.
  - `uv run python -m pytest -q` → 52 passed (34 baseline + 18 new), 2 warnings (anyio/starlette deprecation, not from this change). Tracked DB SHA-256 still `4a41e3e5…`.
  - `git diff --check` → clean.
- **Errors:** ERR-001, ERR-002 (pre-existing, resolved), ERR-003 (introduced in new eval code, resolved). Lab CSS issues above were caught before delivery and are listed here rather than as separate entries.
- **Remaining risks / unverified behavior:** Real app UI is unchanged in look (only edge-case fixes); the redesign waits for the user's pick. Admin console and chat edge-case fixes verified by typecheck/lint/unit tests and code trace, not by a live browser run against a real backend. One e2e miss (paraphrased attrition question refused). Paraphrase retrieval is the weak spot (hit@1 0.50).
- **Open questions for the user:** which direction (and corner/type overrides); whether new uploads should keep defaulting to PUBLIC; marketing docs whose headers say marketing-only but are PUBLIC by `scripts/apply_policies.py`; whether to show locked-document counts (needs a small endpoint); synchronous retrieval inside the async chat route.
- **Outcome:** PARTIAL — edge cases and evals COMPLETE; UI redesign waiting on the user's choice of direction.

## [2026-12-06 16:30 +05:30] Task: build the chosen design (Graphite, round, full motion, Bricolage + Figtree) and add an "Add document" tab

- **User request / acceptance criteria:** "grphite / round 8 to 18 / full motuoin / bricolage + figtree / also add a tab to to add new docs and for whom it is for who all can access who added and similar things". Real app in the Graphite direction with corners 8/12/18 (buttons 12), full motion, Bricolage Grotesque headings and Figtree text; a tab to add documents that sets who each is for and shows who can read it, who added it and related history. Keep every earlier edge-case fix.
- **Starting state:** branch `main`, earlier uncommitted work from this session (edge cases, evals, lab). Baseline: 52 backend tests passing, frontend 8 tests, tsc/oxlint clean, tracked DB SHA-256 `4a41e3e5…`.
- **Investigation:** `app/api/documents.py` (upload → PENDING, policy PATCH queues indexing, soft delete, audit actions), `app/auth/acl.py::can_access` (single access rule), `app/schemas/documents.py` (per-scope validation), `file_registry` (folders → owning department, supported types), `tests/test_admin_api.py` fixture, the whole old frontend (App, AdminConsole, api, types). Decision: compute readers on the server with `can_access` instead of re-implementing the rules in the browser.
- **Changes made:**
  - Backend: `app/api/documents.py` — `readers` (each with the reason: leadership or the scope) and `reader_count` on detail/list, `audience` (named departments/roles/people) on detail/list, `POST /api/documents/access-preview` (draft policy checked with `can_access` on an in-memory stand-in, nothing written), upload failures logged. `app/api/access.py` + `app/schemas/access.py` — `GET /api/access/summary`: documents the current identity can read per department, never counting hidden ones. `app/console.py` + `app/main.py` — ERR-004 fix. `app/schemas/documents.py` — new fields.
  - Frontend structure: `styles/` (fonts, tokens, components ported from the lab with only the Graphite branches), `hooks/` (useChat, useAccessSummary, useDocumentsAdmin, useDocumentDetail, useAccessPreview), `components/ask/` (AskScreen, ClearanceRail, AnswerText, SourceList, Cite), `components/documents/` (DocumentsScreen, DocumentDrawer, AddDocumentScreen, PolicyEditor, AccessPreviewPanel, ReaderList, history), Header, IdentityMenu, Tip, ConfirmDialog, BrandMark, AdminGate; `lib/labels.ts`, `lib/policy.ts`, `lib/suggestions.ts`, date helpers in `lib/format.ts`; `App.tsx` rewritten; `index.css` now imports the new styles (Tailwind no longer imported; package left installed); `index.html` preloads Figtree + Bricolage, theme colour, new `public/secure-rag.svg` tab icon.
  - Fonts: Figtree, Bricolage Grotesque, Geist Mono variable woff2, latin + latin-ext, OFL licences in `public/fonts/`, `font-display: swap`, unicode ranges from fontsource.
  - Earlier fixes kept: abort on identity switch/clear, draft restored on failure, IME-safe Enter, 4,000-character limit, readable errors, non-overlapping 2.5 s poll paused on hidden tabs, stale detail responses ignored, separate load/action errors, admin-only screens.
  - Tests: `tests/test_admin_api.py` +3 (preview uses the real check incl. 400/422/403; readers/count/audience on detail and list, deleted → nobody; summary shows only readable documents and hides pending ones), `tests/test_console.py` (3), `frontend/tests/policy.test.ts` (11).
- **Checks run:**
  - `uv run python -m pytest -q` → PASS, 58 passed (52 + 6).
  - `uv run python -m pytest tests/test_console.py` before the fix → collection error (module missing); with the fix → 3 passed, first test reproduces the cp1252 failure.
  - `npx tsc -b` → PASS. `npx oxlint src` → PASS. `npm test` → PASS, 19 passed (one test of mine had a wrong expectation for a 4 min 59.9 s gap; corrected the fixture, not the code).
  - `npx vite build --outDir <scratch>` → PASS (CSS 32 kB, JS 284 kB; fonts and licences copied).
  - Browser (agent-browser, own Vite on 5199 with `VITE_API_URL` → throwaway backend on 8099 run from a scratch copy of `app/` + `data/` + DB, stub model client so no Groq calls; user's 5173/8000 untouched): desktop 1440×900 and iPhone 14 emulation. Verified: fonts loaded (`document.fonts`: Figtree, Bricolage Grotesque), 0 italic elements, no horizontal overflow (390/390), no console or page errors; Ask answer with citation hover ↔ source and cited spine lifting; engineer sees the leadership gate and sends no admin requests; Add document: empty submit shows field messages, upload + access → success card with added by / readers / status, list and recent update; drawer: readers, history in words, change access shows gains/loses, save, delete dialog (focus on Cancel, Escape closes only the dialog), delete removes the file and updates counts; identity switch during a pending answer drops it.
  - Tracked DB SHA-256 still `4a41e3e5…`; `git status data/` clean.
  - `git diff --check` → clean.
- **Errors:** ERR-004 (pre-existing, resolved), ERR-005 (introduced, caught and resolved before delivery). Smaller issues found by screenshot and fixed: nav icons touching labels, duplicate "Choose a file." message, chip order following database names, two sections both titled "Who can read it", "Departments" instead of the department names in the table and success card, gate copy ("As engineer").
- **Remaining risks / unverified behavior:** Real Groq answers not exercised in the browser (stub client by design); touch-only CSS (`pointer: coarse`) not exercised because the emulation reported a fine pointer. Old components (`AccessPanel`, `AdminConsole`, `ChatMessage`, `SourceCard`, `TopBar`) and the design lab are now unused; left in place pending the user's decision. Tailwind remains a dependency though nothing imports it.
- **Outcome:** COMPLETE (pending the user's review of the live app)

## [2026-12-06 17:00 +05:30] Task: remove unused code, make marketing files marketing-only, add an Evals tab, run the app locally

- **User request / acceptance criteria:** "delete it if it is of no use / so make them marketing only / dont add lesson learnt here / show the eval on the website and make a new tab for this / also run it locally so that i can check this out". The unused lab, old components and Tailwind are gone; the three public marketing files are readable by Marketing (and leadership) only; a new tab shows eval results; the app is running locally. No lessons-learned entries.
- **Starting state:** branch `main` with this session's earlier uncommitted work; 58 backend tests, 19 frontend tests passing; ports 5173/8000/5199/8099 free.
- **Investigation:** Grepped imports for every candidate file: `AccessPanel`, `AdminConsole`, `ChatMessage`, `SourceCard`, `TopBar`, `App.css`, `src/assets/*`, `public/favicon.svg`, `public/icons.svg` unused; `tailwindcss`, `@tailwindcss/vite` and `axios` imported nowhere. `scripts/apply_policies.py` set documents 21, 23, 24 to PUBLIC; `evals/access.py` mirrored it; the README access table already said Marketing + Public. Access is enforced from the database at query time (`allowed_document_ids`). 33 of 75 saved end-to-end answers had retrieved one of those files, so the old run would read as leaks under the new policy; a full re-run was needed.
- **Changes made:**
  - Deleted the design lab (`frontend/lab.html`, `src/lab/`), the five old components, the Vite template leftovers, and the `tailwindcss`, `@tailwindcss/vite` and `axios` packages (`npm uninstall`; `vite.config.ts` without the Tailwind plugin).
  - Database: backed up `securerag.db` and `data/chroma` to the scratchpad, then set documents 21, 23, 24 to Department = Marketing, label Internal, through `PATCH /api/documents/{id}/policy` as the CEO (audit entries written, re-indexed). `scripts/apply_policies.py` now sets all six marketing files (19-24) the same way.
  - Evals: `evals/access.py` without the public-marketing exception; `evals/dataset.json` campaign-pillars question also asked as MARKETING (76 pairs); `evals/rag_eval.py` saves `summary` and per-pair `scored` (with `verdict` and `relevant`) in the run file; `evals/README.md` updated with the new results and the tab.
  - Backend: `app/api/evals.py` + `app/schemas/evals.py`: `GET /api/evals/latest` (leadership only) reads the newest scored files in `evals/results/`, skips unreadable or unscored ones, flags a newer unscored run, and marks a run out of date when any audit event is newer. It never starts a run. Registered in `app/main.py`.
  - Frontend: Evals tab (`Header`, `App`, `AdminGate` with screen-specific copy), `hooks/useEvals.ts`, `lib/evals.ts` (verdicts, filters, grouping, leak total), `components/evals/` (EvalsScreen, LeakHero, AnswerTiles, RetrievalPanel, EvalMatrix, EvalPairDrawer, PlainAnswer, Meter, VerdictIcon), Evals styles in `styles/app.css`. The document list now polls only on Documents and Add document.
  - Tests: `tests/test_evals_api.py` (4), 2 new verdict tests in `tests/test_eval_metrics.py`, access-table test updated, `tests/test_retrieval.py` counts updated (ERR-007), `frontend/tests/evals.test.ts` (7).
  - `README.md`: stack without Tailwind, Evals feature, project tree.
- **Checks run:**
  - Live API after the change: engineer can search 12 (was 15), employee 6, marketing 12; the three files show "Marketing, 4 people".
  - `uv run python -m evals.retrieval_eval` → exit 0; 0 leaks, ACL grants match the table, negative control 36 of 36.
  - `uv run python -m evals.rag_eval --delay 3` → exit 0; 72 model calls, 110,559 tokens, 38/38 correct, 0 leaks, 100% refusals; `--rescore` added the new fields with no API calls.
  - `uv run python -m pytest -q` → first 3 failed (ERR-007), then 64 passed.
  - `npx tsc -b` PASS; `npx oxlint src` PASS (two warnings fixed: render-time counter and icon picked during render); `npm test` 26 passed; `vite build` to scratch PASS; `npm audit --omit=dev` 0 vulnerabilities; `git diff --check` clean.
  - Database diff against the backup: only the 3 document rows, 3 department-access rows and 3 audit entries changed.
  - Browser (agent-browser, against the running app on 5173/8000; no questions asked, so no Groq calls): engineer sees the leadership gate; CEO sees the leak headline, tiles, search table and question-by-role grid; a cell opens the answer panel (focus on Close, Escape closes, focus returns to the cell); the "Needs a look" filter shows its empty message; iPhone 14: no sideways scroll (390/390), tiles two per row, grid becomes chips, panel becomes a bottom sheet (ERR-008 fixed); no console or page errors; Documents lists the three files as Marketing, 4 people.
- **Errors:** ERR-006 (dev auto-reload hang, mitigated), ERR-007 (resolved), ERR-008 (resolved).
- **Running for the user:** backend `uv run uvicorn app.main:app --host 127.0.0.1 --port 8000` (no `--reload`, ERR-006) and frontend `npm run dev` on 5173, both started from this session.
- **Remaining risks / unverified behavior:** Chat answers in the running app call Groq with the user's keys (not exercised here). The eval tab shows saved runs only; a new end-to-end run costs about 110k tokens. `--reload` hang not root-caused. Earlier open item still open: synchronous retrieval inside the async chat route.
- **Outcome:** COMPLETE

## [2026-12-06 19:00 +05:30] Task: shared-password sign-in page and a free Render deployment

- **User request / acceptance criteria:** "can we deploy this on vercel?" then "yes create a login page but is tehre any free hosting soln to this". Approval-gate answers: sign-in = **one shared password + the existing identity switcher**; hosting = **Render only, on the user's other Render account**; look = **one page in the current graphite style**, shown with desktop and phone screenshots. Swapping PyTorch for ONNX was presented as required for Render's 512 MB free plan and approved through the Render choice. No commit, push or deploy was asked for; none done.
- **Starting state:** branch `main`, large uncommitted work from the earlier tasks in this session (see entries above). Baseline: 64 backend tests, 26 frontend tests passing.
- **Investigation:** Vercel: Python functions are capped at 500 MB and PyTorch alone is ~506 MB; data lives on local disk; the ingestion thread runs in the background; Hobby is non-commercial. Render docs: free = 512 MB RAM, 0.1 CPU, sleeps after 15 min, ~1 min wake, ephemeral disk (no disk on free), `RENDER=true` always set, Python from `.python-version`, uv used when `uv.lock` exists, node/npm present in native runtimes. Chroma's `ONNXMiniLM_L6_V2` gives the same all-MiniLM-L6-v2 vectors through onnxruntime (already installed with chromadb).
- **Plan:** (1) ONNX embeddings, drop sentence-transformers; (2) rebuild the gitignored indexes at build time; (3) signed-cookie sign-in guarding `/api/*`, fail closed when hosted; (4) one sign-in page + sign-out in the identity menu; (5) FastAPI serves the built site (one service, one origin); (6) `render.yaml`.
- **Changes made:**
  - `app/retrieval/embeddings.py` — runs all-MiniLM-L6-v2 through Chroma's ONNX build (model cached in `data/models/`); same public API (`embed_documents`, `embed_query`, `dimension`); unknown model names now raise instead of silently loading something else.
  - `pyproject.toml`, `uv.lock` — `uv remove sentence-transformers`: 36 packages dropped (torch, transformers, scipy, scikit-learn, CUDA wheels…), none added, no versions changed. Backup of the old lock in the scratchpad.
  - `.gitignore` — `data/models/`.
  - `app/retrieval/indexer.py` — `write_document_index()` split out of `index_document()` unchanged (verified: no original line lost) so the index can be rebuilt without touching the database.
  - `scripts/build_indexes.py` (new) — downloads the model and rebuilds Chroma + BM25 for every INDEXED document; exits 1 on any failure.
  - `app/auth/session.py`, `app/api/auth.py`, `app/schemas/auth.py` (new) — `APP_PASSWORD` sign-in: HMAC-signed HttpOnly SameSite=Lax cookie (7 days, Secure on https), key mixes in the password so changing it signs everyone out, `/api/*` guarded except `/api/auth/*`, 401 `{"code":"login_required"}`, 10 wrong passwords per address per 10 min → 429 + Retry-After, server refuses to start when `RENDER`/`REQUIRE_LOGIN` is set without a password. Sign-in keys are read from the real environment first, then the project `.env`.
  - `app/main.py` — installs the guard before CORS (so 401s keep CORS headers), includes the auth router, checks configuration and warns when the search index is empty at startup, serves `frontend/dist` last with long cache for hashed assets and `no-cache` for the rest.
  - `render.yaml` (new) — one free Python web service (Singapore), build = `uv sync --locked --no-dev` + `npm ci` + `npm run build` + `build_indexes.py`, start = `.venv/bin/python -m uvicorn … --proxy-headers`, health `/health`; asks for `APP_PASSWORD` and `GROQ_API_KEYS`, generates `SESSION_SECRET`.
  - Frontend: `lib/api.ts` (same-origin API base in production, `credentials: "include"`, signed-out event on `login_required`, `getSession`/`signIn`/`signOut`), `hooks/useSession.ts`, `components/SignInScreen.tsx`, `components/SignInGate.tsx`, `main.tsx`, `App.tsx` (sign-out + error toast), `Header.tsx`, `IdentityMenu.tsx` (Sign out footer, Tab/Shift+Tab focus), `BrandMark.tsx` (shackle class for the unlock motion), `lib/errors.ts` (`isLoginRequired`), `types/index.ts`, `styles/app.css` (sign-in section; identity menu tall enough for all people plus Sign out; wordmark kept on the phone sign-in page), `components/ask/ClearanceRail.tsx` (rail note no longer says "no sign-in").
  - Tests: `tests/test_auth.py` (14), `frontend/tests/lib.test.ts` (+1).
  - Docs: `README.md` (sign-in, ONNX model, Render section, tree, cheat sheet), `.env.example` (`APP_PASSWORD`, `SESSION_SECRET`).
- **Checks run:**
  - Embedding parity, ONNX vs sentence-transformers on all 138 chunks + 36 questions — PASS; min cosine 1.000000, identical top-8 for 36/36.
  - Memory on Windows — before 538 MB working set; after: 124 MB idle, 274 MB peak with model + 36 searches.
  - Fresh-clone simulation in the scratchpad (197 tracked/unignored files, the Render build steps) — PASS; 36/36 documents, 138 chunks; retrieval eval identical to before (hybrid hit@1/3/5/8 0.82/0.95/0.97/1.00, recall 0.97, MRR 0.89; 0 leaks; 36/36 with the access check off).
  - Fail-closed start with `RENDER=true` and no password — PASS (RuntimeError, exit 3).
  - HTTP checks on the simulated service — PASS: 401 + code before sign-in, wrong password 401, right password 204 + HttpOnly cookie, API 200, logout 204, then 401; hashed assets `immutable`, index `no-cache`.
  - Browser (agent-browser, 1440×900 and iPhone 14 with CDP touch emulation) — PASS: focus in the field, empty and wrong-password errors with `aria-invalid`, show/hide, sign in, reload keeps the session, Sign out by keyboard, reload stays signed out, clearing the cookie mid-session shows "Your session ended…", lock shackle rotates on success (-28°), phone has no horizontal scroll, 16px input and 44px Sign out under touch, all 9 people + Sign out visible without scrolling, 0 console errors. Dev site (5173 → 8000 with a password) signs in; Evals shows 0 leaks / 76 cells; Documents lists 36.
  - `uv run python -m pytest -q` — PASS, 78 passed.
  - `npx tsc -b`, `npx oxlint src` — PASS. `npm test` — PASS, 27/27. `vite build` (to scratchpad) — PASS.
  - `git diff --check` — PASS (only Git's LF→CRLF notices). `securerag.db` untouched by this task.
- **Errors:** ERR-009, ERR-010, ERR-011.
- **Remaining risks / unverified behavior:** the Render build itself was not run (only simulated on Windows); Linux memory not measured; free-plan disk resets drop uploads and access changes made in the hosted copy; the shared password does not identify people (anyone with it can pick any identity, as the user chose); `uv` at runtime on Render is avoided rather than confirmed.
- **Outcome:** COMPLETE (deployment itself pending the user's push and Render setup)

## [2026-12-06 20:15 +05:30] Task: Render CLI accounts per folder, then deploy SecureRAG to the personal Render account

- **User request / acceptance criteria:** (1) "i want to set different redner account cli for my personla proj insie this D:\CODIN PLAYGROUND\ML-AI dir"; (2) "make [work account] render only limited to [the work projects folder]"; (3) "for this particualr proj give the render cli auth so that you can deploy this". Approval-gate answers: outside the work projects folder use the **personal** login; **commit + push to main**; **create the service with the CLI**; **generate the sign-in password and copy the Groq keys from .env**.
- **Starting state:** `main` at `50f39ec`, all of this session's work uncommitted (122 files). Render CLI v2.37.0 logged in only to the work workspace in `~\.render`.
- **Investigation:** Render CLI docs: `RENDER_CLI_CONFIG_DIR` moves the login and state folder (checked on v2.37.0 with an empty folder: it asked for a login). The CLI cannot create Blueprints (`blueprints validate` only) but can `services create`. Render docs: services created from a public repository URL are deployed manually (no auto-deploy). The GitHub repository is public. A scan of the 122 files found no passwords, keys or local test passwords.
- **Changes made (outside the repository):** `~\.config\render\render-account.ps1` (new; dot-sourced from both PowerShell profiles) and `~/.bashrc` (new) wrap `render` so calls inside the work projects folder use a separate work login folder; the work login moved there from `~\.render` (same checksum); the personal login lives in the default `~\.render` (workspace "My Workspace"). `~/.bash_profile` created with Git for Windows' standard content.
- **Changes made (repository / Render):**
  - Commit `f5468e3` "feat: redesigned UI, evals, sign-in and Render deployment" (author Aditya, no AI attribution) pushed to `origin/main`.
  - Render web service `securerag` (`srv-dcan65e7bikc73d32c9g`), free plan, Singapore, https://securerag-jcjv.onrender.com, same build/start commands and health check as `render.yaml`, auto-deploy off. Env: generated `APP_PASSWORD` and `SESSION_SECRET`, `GROQ_API_KEYS` and `GROQ_MODEL` copied from `.env` by a script (values never printed), `REQUIRE_LOGIN`, `NODE_VERSION=24`, `PYTHONUNBUFFERED`.
- **Checks run:**
  - `render whoami` from fresh PowerShell 7, Windows PowerShell and Git Bash in the work projects folder and its subfolders (any case), a similarly named top-level folder, this project's folder, openCODE and home — PASS: work login only inside the work projects folder; variable restored after every call. cmd.exe (no wrapper) gets the personal login.
  - `render blueprints validate ./render.yaml` — PASS (1 service).
  - First deploy `dep-dcan65m7bikc73d32d5g` of `f5468e3` — PASS: live in ~2 min; build log shows Python 3.13.18, Node 24.23.0, "Indexed 36 of 36 documents, 138 chunks", no start-up warnings.
  - HTTPS checks against the live URL — PASS 12/12: health, website (`no-cache` index), session before/after sign-in, API 401 before sign-in, wrong password 401 without cookie, right password 204 with HttpOnly + Secure + SameSite=Lax cookie, 36 documents (CEO), access summary (engineer, 12 searchable), evals, one question answered with a source in 5.9 s, sign-out then 401.
  - Browser (agent-browser, 1440×900) on the live URL — PASS: sign-in page with Figtree and Bricolage loaded, sign-in opens the app, no console errors. Recent server logs: no errors, warnings or memory messages.
- **Errors:** ERR-012.
- **Remaining risks / unverified behavior:** no auto-deploy (redeploy with `render deploys create srv-dcan65e7bikc73d32c9g` after each push); free-plan disk resets lose uploads and access changes made on the hosted copy; the service sleeps after 15 min idle; `npm ci` on Render reported 2 high-severity advisories in the frontend dependencies (not investigated); memory use on Render not measured beyond the absence of errors; this log entry is written after the push, so it is uncommitted.
- **Outcome:** COMPLETE

## [2026-12-06 20:25 +05:30] Task: show evals on the hosted copy; put the password in the README

- **User request / acceptance criteria:** "why no evals show evals" (the live Evals tab was empty); then "put pw in the github readme".
- **Investigation:** live `/api/evals/latest` as the CEO returned no retrieval or end-to-end results; `evals/results/` had been git-ignored this session, so no run was deployed (ERR-013). The repository is public; the documents the eval answers quote are already in it.
- **Approvals:** the first commit/push attempt was blocked by the permission check; the user then chose "Yes: commit, push, redeploy". The README password was the user's explicit request; I told them the repository is public, so anyone can sign in, use the Groq keys and act as any identity until `APP_PASSWORD` is changed.
- **Changes made:**
  - `evals/results/20261206-163816-retrieval.json`, `evals/results/20261206-163922-rag.json` — force-added (newest runs); ignore rule kept for new local runs.
  - `.gitignore`, `evals/README.md` — how to publish a new run.
  - `README.md` — "Live demo" section with the URL, the password, how identities work and the free-plan limits.
  - Commits `577e2ec` (evals) and `f9530b1` (README) pushed to `main`; deploy of `577e2ec` (README isn't served, so no redeploy for `f9530b1`).
- **Checks run:**
  - Local: `/api/evals/latest` with only the two committed files — PASS, identical to the full folder.
  - Deploy `dep-dcana18jo6nc73c04v40` — PASS, live at 20:18.
  - Live API as the CEO — PASS, retrieval and end-to-end present; engineer 403 (leadership only, by design).
  - Browser on the live site as the CEO — PASS, Evals tab shows "0 leaks", 76 matrix cells, no console errors.
- **Errors:** ERR-013 (resolved).
- **Remaining risks / unverified behavior:** the password is public; the live site shows the committed runs only, so new local eval runs need publishing (see `evals/README.md`); this log entry is uncommitted.
- **Outcome:** COMPLETE

## [2026-12-06 20:45 +05:30] Task: remove the old company name from the project and website

- **User request / acceptance criteria:** remove the company name "from evrywhre in this proj and website". Approval-gate answers: no company name in the documents ("no need to write the prvt tech pvt limited"), so neutral wording; demo emails `@example.com`; database renamed `securerag.db`; **re-run both evals**; **redact the logs, keep git history**; **commit, push, redeploy** when checks pass.
- **Investigation:** 37 places in tracked text files (website label and title, API title, database file name, 9 demo emails in code/tests/scripts/README/frontend/database, README, evals dataset and README, corpus manifest), plus 16 documents: 6 ReportLab PDFs (header line, title, 5 sentences), 2 Word bodies and 6 Word page headers (the app's loader skips headers), 2 Excel sheets and a table definition, 1 text and 1 Markdown file. `pytest`'s `monkeypatch` matched the search and was left alone.
- **Plan:** one checked script (each phrase must be found or nothing is written); PDFs edited inside their content stream so positions and reading order stay (an overlay would move the text to the end of the page and break citations); Word/Excel edited inside their XML parts; documents re-registered through the app's own `sync_document_directory()` (version 2, policy kept, audit written) and re-indexed with `python -m app.retrieval.indexer`.
- **Changes made:**
  - Website: `sr-brand-org` label removed from `Header.tsx`, `SignInScreen.tsx` and `app.css`; `<title>` is "SecureRAG". API title "SecureRAG".
  - `monke_second_brain.db` → `securerag.db` (`git mv`, `app/db/database.py`, README, `file_structure.txt`, `.gitignore` comment); 9 `users.email` rows → `@example.com`; same emails in `seed.py`, `users.py` docstring, scripts, frontend demo users, tests and README.
  - Documents: header line and company name removed; neutral wording ("Company Overview", "The company operates…", "Position us as…", "We build…", "We favour…", "The platform is…", "company vendors", "Brand Guidelines", "FY2026 Budget Snapshot", "Build With Us", "pilot of SecureRAG"). `data/CORPUS_MANIFEST.json` `company` field removed.
  - Evals: dataset question "How much cash did the company hold…"; README "Latest results" rewritten with the new runs; old published runs untracked (`git rm --cached`, files kept locally), new runs `20261206-203203-retrieval.json` and `20261206-203210-rag.json` published with `git add -f`.
  - Logs: earlier entries in both engineering logs redacted at the user's request (work-account folder, the user's quoted message, paths, old database name). Git history keeps the old wording.
  - Backups of the database, documents, manifest, Chroma and BM25 in the scratchpad before any change.
- **Checks run:**
  - Rename script — PASS: every phrase found once (or as expected), 28 text files, 6 PDFs, 8 Word/Excel files written.
  - Text of every document before vs after through the app's loaders — PASS: 11 changed exactly as intended, 25 unchanged, none mentions the name. Company overview PDF rendered before/after: identical layout, title re-centred.
  - Database — PASS: 0 rows mention the name; sync `[UPDATED]` 16, `[UNCHANGED]` 20, no new or deleted; indexer 16 indexed, 0 failed; 36 INDEXED, 138 chunks.
  - Search of every tracked and new file (lockfiles included) — PASS: only the old eval results, which are no longer published.
  - `uv run python -m pytest -q` — PASS, 78 passed. `npx tsc -b`, `npx oxlint src` — PASS. `npm test` — PASS, 27/27. `vite build` — PASS, title "SecureRAG", no mention in built assets.
  - `python -m evals.retrieval_eval` — hybrid hit@1 0.87 (was 0.82), MRR 0.92 (was 0.89), 0 leaks, 36/36 with the ACL removed. `python -m evals.rag_eval` (gpt-oss-20b, 76 pairs, 108,179 tokens, 0 errors) — 100% correct, 100% cite a document holding the answer (was 97%), 0 leaks, 100% clean refusals.
  - Browser (agent-browser, 1440×900) on the local dev site — PASS: tab title and brand "SecureRAG", no mention on Ask, Documents (36 rows) or Evals ("0 leaks", 76 cells, not stale), no console errors.
- **Errors:** None encountered.
- **Remaining risks / unverified behavior:** old commits on GitHub still contain the name (history kept by choice); browsers that remembered an old demo identity simply fall back to the default user; the local backend now uses the password `securerag-local`.
- **Outcome:** COMPLETE locally; commit, push, redeploy and live check follow.
