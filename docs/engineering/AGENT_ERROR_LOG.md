# Agent error log

Append-only. IDs increment across entries.

## [2026-12-06] ERR-001: Chat returns an unhandled 500 when no Groq key is configured

- **Context:** `POST /api/chat` (`app/api/chat.py`), found by code trace.
- **Expected:** A JSON error the frontend can show.
- **Observed:** `SecureRAGService()` was built outside the `try`; `LLMSettings.get_groq_keys()` raises `ValueError`, giving an unhandled 500 without CORS headers, so the browser only saw "Failed to fetch".
- **Classification:** PRE-EXISTING
- **Root cause:** Service construction (which builds the Groq client) sat outside the error handling.
- **Resolution:** Construct the service inside a `try`; map the configuration `ValueError` to 503 "The answer service is not configured on the server: no Groq API key is set."
- **Verification:** `tests/test_chat.py::test_chat_without_groq_key_returns_503_with_readable_detail` fails on the original file, passes after.
- **Status:** RESOLVED

## [2026-12-06] ERR-002: gpt-oss citations `【S1】` were dropped, so answers showed no sources

- **Context:** End-to-end eval smoke run, `fin-q2-revenue` as FINANCE_HEAD.
- **Expected:** `[S1]` markers parsed into citations.
- **Observed:** Answer text "…INR 108.2 million…【S1】【S2】." with `citations: []`.
- **Classification:** PRE-EXISTING
- **Root cause:** `sanitize_citations` and `get_cited_sources` only matched `\[S(\d+)\]`; gpt-oss models often use their native full-width `【S1】` / `【S1†L3-L5】` form.
- **Resolution:** `normalize_citation_markers` in `app/llm/prompts.py` rewrites full-width and grouped (`[S1, S2]`) markers to `[S#]` before sanitising; unknown IDs are still removed.
- **Verification:** `tests/test_citations.py` 3 failed before, 4 passed after; full e2e run afterwards has 0 raw `【` markers and every non-refusal answer has citations.
- **Status:** RESOLVED

## [2026-12-06] ERR-003: Eval scorer missed facts written with non-breaking hyphens

- **Context:** `evals/metrics.py::normalise`, first full e2e run.
- **Expected:** "2026‑09‑30" (U+2011) matches the fact "2026-09-30".
- **Observed:** 5 correct answers scored as "missed facts" (85% instead of 97%).
- **Classification:** INTRODUCED (new eval code)
- **Root cause:** Normalisation mapped en/em dashes only, not U+2010/2011/2012/2212.
- **Resolution:** Map all hyphen look-alikes to "-"; added `test_normalise_maps_hyphen_lookalikes`; re-scored the saved run offline with `--rescore` (no new API calls).
- **Verification:** `tests/test_eval_metrics.py` 12 passed; rescore → 97% correct, the one remaining miss is a genuine model refusal (retrieval ranked the answer document first).
- **Status:** RESOLVED

## [2026-12-06] ERR-004: Uploads fail with a 500 when server output goes to a file or pipe on Windows

- **Context:** `POST /api/documents/upload` → `file_registry.register_file`, found while testing the new Add document tab against a throwaway backend whose stdout was redirected.
- **Expected:** Upload registers the file (201) whatever the server's output target.
- **Observed:** "Upload failed while registering the document." (500); the uploaded file was deleted again. No cause in the log because the endpoint's catch-all swallowed it.
- **Classification:** PRE-EXISTING (environment-dependent)
- **Root cause:** `register_file` prints `[NEW] <path> → PENDING_POLICY`. Redirected stdout on Windows is encoded as cp1252, which has no "→", so `print()` raised `UnicodeEncodeError` inside the upload transaction. File names with characters outside cp1252 would fail the same way, and the ingestion thread's prints share the risk.
- **Resolution:** `app/console.py::make_console_output_safe()` sets `errors="backslashreplace"` on stdout/stderr, called first in the startup hook (`app/main.py`); UTF-8 consoles print unchanged. The upload catch-all now logs the exception (`logger.exception`) before returning its generic 500.
- **Verification:** `tests/test_console.py`: the cp1252 case raises without the fix and passes with it (3 passed). Live re-run with redirected output: log shows `[NEW] technology/launch_checklist_ui_test.md \u2192 PENDING_POLICY`, upload 201, policy PATCH 200.
- **Status:** RESOLVED

## [2026-12-06] ERR-005: Two quick chip clicks in the access editor kept only the second

- **Context:** New `PolicyEditor` (Documents drawer), browser check that toggled two department chips in one tick.
- **Expected:** Both toggles apply (Finance off, Marketing on).
- **Observed:** Finance stayed selected; only Marketing changed.
- **Classification:** INTRODUCED (new code, caught before delivery)
- **Root cause:** Each click built the next draft from the draft captured at render time; the second click overwrote the first.
- **Resolution:** `PolicyEditor` passes an updater (`onChange((current) => …)`); the drawer and the Add document screen apply it with functional `setState`.
- **Verification:** Same browser script → pressed chips `Marketing, Technology`; diff shows Ananya "gains access", Nisha "loses access". `npx tsc -b`, `npx oxlint src` clean.
- **Status:** RESOLVED

## [2026-12-06] ERR-006: Backend auto-reload hung, so a new route answered 404

- **Context:** `uv run uvicorn app.main:app --reload` (the README's dev command), started to run the app locally; source files were then edited.
- **Expected:** The server restarts on file changes and serves new routes.
- **Observed:** Log showed `WatchFiles detected changes … Reloading...` and nothing after it. The old worker kept serving, so `GET /api/evals/latest` returned 404 though the router was registered.
- **Classification:** ENVIRONMENT (Windows dev server; not caused by this change)
- **Root cause:** Not confirmed. The ingestion thread is a daemon with a 5 s join, so it is not the obvious blocker; the embedding model or Chroma may keep the worker alive.
- **Resolution:** Restarted the server without `--reload` for the local run. No code change.
- **Verification:** After the restart, the route answered 403 for the engineer and 200 for the CEO.
- **Status:** MITIGATED (with `--reload`, restart by hand when a reload hangs)

## [2026-12-06] ERR-007: Retrieval tests failed after the marketing access change

- **Context:** `uv run python -m pytest -q` after making three marketing files marketing-only, as the user asked.
- **Expected:** The suite passes against the new policy.
- **Observed:** 3 failed in `tests/test_retrieval.py`: engineer 12 ≠ 15, employee 6 ≠ 9, finance head 18 ≠ 21.
- **Classification:** INTRODUCED (expected result of the requested policy change)
- **Root cause:** The tests hard-code per-role document counts from the real database, and those counts included the three formerly public marketing files.
- **Resolution:** Updated the three expected counts, with a comment giving the per-folder breakdown (6 technology + 6 company-wide = 12, and so on). No assertion was loosened.
- **Verification:** `uv run python -m pytest -q` → 64 passed.
- **Status:** RESOLVED

## [2026-12-06] ERR-008: Eval table bars overflowed their card on phones

- **Context:** New Evals screen, iPhone 14 emulation, "Found every answer document" row.
- **Expected:** Label, figure and bar fit inside the card.
- **Observed:** The bar ended 16 px past the card edge.
- **Classification:** INTRODUCED (caught before delivery)
- **Root cause:** The shared phone-table rule `.sr-table td::before { flex: none }` comes later in the stylesheet with equal specificity, so it overrode the eval-table rule that lets long labels wrap.
- **Resolution:** Scoped the rule as `.sr-table.sr-eval-table td::before` (one more class) and kept the figure and bar unshrinkable.
- **Verification:** A scripted check of every meter on the phone layout found 0 past their table's edge; the screenshot shows the label wrapping.
- **Status:** RESOLVED

## [2026-12-06] ERR-009: Hashed build assets served with `no-cache` on Windows

- **Context:** `app/main.py` `FrontendFiles.get_response`, checked with curl against the simulated production service.
- **Expected:** `/assets/*.js|css` → `Cache-Control: public, max-age=31536000, immutable`.
- **Observed:** `no-cache` on every file.
- **Classification:** INTRODUCED
- **Root cause:** Starlette's `StaticFiles` hands the path over with OS separators, so on Windows it is `assets\index-….js` and `startswith("assets/")` was false.
- **Resolution:** normalise with `path.replace("\\", "/")` before the check.
- **Verification:** curl on the simulated service: assets `immutable`, `index.html` `no-cache`.
- **Status:** RESOLVED

## [2026-12-06] ERR-010: Focus left the password field after a wrong password

- **Context:** `frontend/src/components/SignInScreen.tsx`, browser check of a wrong password.
- **Expected:** after the error, focus stays in the field with the text selected for a retry.
- **Observed:** focus went to `body`; `select()` did nothing.
- **Classification:** INTRODUCED
- **Root cause:** the input was `disabled` while the request ran; disabling a focused element drops focus.
- **Resolution:** `readOnly` instead of `disabled` while pending/unlocking (the submit button stays disabled).
- **Verification:** agent-browser: after a wrong password `document.activeElement` is the input and all 11 characters are selected.
- **Status:** RESOLVED

## [2026-12-06] ERR-011: Identity menu cut off "Sign out" behind a scroll; phone sign-in lost its wordmark

- **Context:** `frontend/src/styles/app.css`, screenshots of the identity menu with the new Sign out footer and the sign-in page at iPhone 14 size.
- **Expected:** all people and Sign out visible at once where the screen allows; the sign-in page shows the SecureRAG wordmark on phones.
- **Observed:** the menu's fixed `max-height: 380px` made 9 people + footer scroll; the header's narrow-screen rule hid the wordmark on the sign-in page too.
- **Classification:** INTRODUCED
- **Root cause:** the old max height predates the footer; the shared `.sr-brand-name` hide rule also matched inside `.sr-signin-brand`.
- **Resolution:** `max-height: min(540px, calc(100dvh - var(--header-h) - 24px))`; a scoped rule keeps the wordmark inside `.sr-signin-brand`.
- **Verification:** iPhone 14 and 1440×900: 9 options, no scroll (504 px), Sign out in view; sign-in wordmark `display: inline`; header still hides it on phones; no horizontal scroll.
- **Status:** RESOLVED

## [2026-12-06] ERR-012: Live-check script crashed printing the answer on the Windows console

- **Context:** scratchpad `live_check.py` (not project code), printing the chat answer from the deployed service.
- **Expected:** the answer printed after PASS.
- **Observed:** `UnicodeEncodeError: 'charmap' codec can't encode character '\u2011'` (a non-breaking hyphen in "SEV-1").
- **Classification:** ENVIRONMENT
- **Root cause:** the Windows console uses cp1252.
- **Resolution:** `sys.stdout.reconfigure(encoding="utf-8", errors="replace")` in the script. The request itself had succeeded, so the rerun asked the question a second time (two Groq calls in total).
- **Verification:** rerun printed all 12 checks as PASS.
- **Status:** RESOLVED

## [2026-12-06] ERR-013: Evals tab empty on the hosted copy

- **Context:** https://securerag-jcjv.onrender.com, Evals tab; `GET /api/evals/latest` as the CEO. Reported by the user ("why no evals show evals").
- **Expected:** the same retrieval and end-to-end results as the local Evals tab.
- **Observed:** 200 with `retrieval: null, end_to_end: null`, so the tab showed no results. (Non-leadership identities get 403 by design.)
- **Classification:** INTRODUCED
- **Root cause:** this session added `evals/results/` to `.gitignore`, so no saved run was in commit `f5468e3`; the endpoint only reads files from that folder and never runs an eval.
- **Resolution:** commit the newest retrieval run (`20261206-163816-retrieval.json`) and end-to-end run (`20261206-163922-rag.json`) with `git add -f`; the ignore rule stays for new local runs. `.gitignore` comment and `evals/README.md` now say how to publish a new run. Commit, push and redeploy are waiting for the user's approval (the first attempt was blocked by the permission check).
- **Verification:** locally, `/api/evals/latest` with only those two files returns a response identical to the full results folder (retrieval and end-to-end present, `unscored_run: false`). Commit, push and redeploy approved by the user; commit `577e2ec`, deploy `dep-dcana18jo6nc73c04v40` live. Live: CEO gets retrieval and end-to-end results (engineer still 403, by design); browser shows "0 leaks" and 76 matrix cells.
- **Status:** RESOLVED

## [2026-12-06] ERR-014: Commit went out with two leftover mentions of the old name

- **Context:** final scan before commit `fa5c601` (company-name removal).
- **Expected:** the scan blocks the commit if any staged file still mentions the old name.
- **Observed:** the scan reported the work log and `securerag.db`, but the command went on to commit, push and start a deploy, because the scan only printed and did not stop the chain.
- **Classification:** INTRODUCED
- **Root cause:** (1) my new work-log entry named the old database file; (2) after the email update, SQLite kept one old email as leftover bytes in unused space inside a page (not visible to queries; my column scan therefore reported 0). (3) The scan was not wired to stop the commit.
- **Resolution:** reworded the log line; `VACUUM` on `securerag.db` (integrity ok, all 15 tables and 167 rows identical before and after); follow-up commit and redeploy.
- **Verification:** byte-level scan of every tracked file (lockfiles excluded; PDF, Word and Excel contents were checked through their streams and XML) finds no mention; `pytest` 78 passed.
- **Status:** RESOLVED
