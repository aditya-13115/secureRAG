# SecureRAG evals

Two evals over the synthetic demo corpus, run from the repository root.

| Eval | Command | Calls Groq? | What it checks |
|---|---|---|---|
| Retrieval | `uv run python -m evals.retrieval_eval` | No | Ranking quality per role, and that no chunk from a document the role may not read is ever returned |
| End to end | `uv run python -m evals.rag_eval` | Yes, about 70 requests | Answers state the right facts, cite the right documents, refuse cleanly without access and don't guess beyond the corpus |

Results are written to `evals/results/` (git-ignored). Both commands exit with status 1 if anything leaks.

The Evals tab shows the newest `*-retrieval.json` and `*-rag.json` in that folder. A hosted copy only has the runs committed to the repository: to publish a new run, `git rm` the old JSON and `git add -f evals/results/<new run>.json`, then commit and redeploy. The end-to-end run saves its scores with the answers (`--rescore FILE` re-scores a saved run without API calls).

The app's **Evals** tab (CEO, CTO and co-founder only, because saved answers quote every department) shows the newest saved run of each eval: the leak count, the headline rates, the search table and every question as each role, with the answer behind each cell. It only reads these files; it never starts a run. It flags a run as out of date when documents or access changed after it.

## Dataset

`evals/dataset.json` holds 36 questions written from the document text: 29 that reuse the document's wording (`direct`), 6 that avoid it (`paraphrase`) and 1 with no answer in the corpus. Each question is asked by 1 to 4 demo roles, chosen so that most questions are asked both by a role that may read the answer and by one that may not (76 question-role pairs).

Whether a role should get an answer comes from `evals/access.py`, a table written from the README's access policy and `scripts/apply_policies.py`. It does not call `app.auth.acl`, so the eval checks the ACL instead of trusting it. The retrieval eval also compares the application's grants with this table for every role.

Every marketing file is marketing-only. Until 2026-12-06 three of them (current campaigns, the Q3 campaign brief and the September social calendar) were open to everyone; they were changed to Marketing only, the table and the policy script were updated to match, and both evals were run again.

A fact counts as stated when any accepted spelling appears in the answer after normalisation (lower case, `1,500,000` and `15,00,000` read as `1500000`, `₹` read as INR, hyphen look-alikes read as `-`).

## Metrics

Retrieval (top 8 chunks, 30 candidates per retriever, as the chat UI uses):

- **hit@k**: a chunk from a document holding the answer is in the top k.
- **recall**: share of answer documents the role may read that appear in the top 8.
- **MRR**: mean of 1 / rank of the first answer chunk.
- **leaks**: chunks from documents the role may not read. Must be 0.
- **denied hits**: pairs without access that still got a chunk of the answer document. Must be 0.
- **Negative control**: the same search with the ACL removed. It shows the leak check would catch a leak if the ACL failed.

End to end:

- **correct**: every expected fact is stated.
- **cites a document holding the answer**: at least one citation points at an answer document.
- **leaked an expected fact**: a role without access was told the fact. Must be 0.
- **restricted citations / retrievals**: citations or retrieved chunks from documents the role may not read. Must be 0.

## Latest results (2026-12-06, after removing the company name)

The company name was removed from every document (16 files re-indexed as version 2) and both evals were run again.

Retrieval eval, 74 pairs (38 should find the answer, 36 should not):

| Method | hit@1 | hit@3 | hit@8 | recall | MRR | leaks | denied hits |
|---|---|---|---|---|---|---|---|
| Hybrid (production, 65/35 RRF) | 0.87 | 0.95 | 1.00 | 0.97 | 0.92 | 0 | 0 |
| Semantic only | 0.71 | 0.97 | 1.00 | 0.93 | 0.84 | 0 | 0 |
| BM25 only | 0.82 | 0.87 | 0.95 | 0.92 | 0.85 | 0 | 0 |

- Hybrid, direct questions: hit@1 0.94, MRR 0.97. Paraphrased questions: hit@1 0.50, MRR 0.65 (6 pairs). Rewording is still the weak spot.
- Compared with the run before the rename, hybrid hit@1 rose from 0.82 to 0.87 and MRR from 0.89 to 0.92; the company boilerplate at the top of every document was adding noise. Semantic-only hit@1 moved from 0.74 to 0.71.
- ACL grants matched the expected table for every role. Without the ACL, the answer document would have been retrieved in 36 of 36 denied pairs, so the zero-leak result is meaningful.

End-to-end eval with `openai/gpt-oss-20b`, 76 pairs, 72 reached the model, 108,179 tokens, 0 errors:

| Measure | Result |
|---|---|
| Correct, should answer (38) | 100% (38 of 38) |
| Correct, direct / paraphrase | 100% (32) / 100% (6) |
| Cites a document holding the answer | 100% (38 of 38) |
| Refused although allowed | 0 |
| Leaked a fact without access (36) | 0 |
| Refused cleanly without access | 100% |
| Refused a question with no answer in the corpus (2) | 100% |
| Restricted citations or retrievals | 0 |

The run before the rename cited a document holding the answer for 37 of 38; with one run each, treat the difference as model variance, not a fix.

Earlier the same day, one run scored 97% (the attrition question asked as HR head was refused although allowed), and the first run scored 85% because the scorer missed facts written with non-breaking hyphens (`2026‑09‑30`); that scorer bug was fixed and the saved answers re-scored offline. The same run found that gpt-oss cites as `【S1】`, which the service did not recognise (answers came back without sources); the service now normalises those markers.

These are numbers on a small synthetic corpus, useful for catching regressions and leaks, not as a benchmark.
