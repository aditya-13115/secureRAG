export interface ChatRequest {
  query: string;
  top_k?: number;
}

export interface Citation {
  source_id: string;
  citation: string;
  document_id: number | null;
}

export interface ChatResponse {
  answer: string;
  citations: Citation[];
  retrieval_count: number;
  model: string;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

export interface DemoUser {
  id: number;
  name: string;
  email: string;
  role: string;
  department: string;
  accent: string;
  description: string;
}

export interface RoleGroup {
  role: string;
  department: string;
  users: DemoUser[];
}

export type AccessScope =
  | "PUBLIC"
  | "DEPARTMENT"
  | "ROLE"
  | "USER";

export type Classification =
  | "PUBLIC"
  | "PUBLIC_INTERNAL"
  | "INTERNAL"
  | "CONFIDENTIAL"
  | "RESTRICTED";

export interface IdentitySummary {
  id: number;
  email: string;
  name: string;
  role: string;
  department: string;
}

export interface AdminDocument {
  id: number;
  document_key: string;
  title: string;
  filename: string;
  relative_path: string;
  source_type: string;
  classification: string;
  access_scope: string;
  status: string;
  version: number;
  file_size: number;
  checksum: string;
  created_at: string;
  updated_at: string;
  indexed_at: string | null;
  last_seen_at: string | null;
  created_by: IdentitySummary | null;
  policy_updated_by: IdentitySummary | null;
  policy_updated_at: string | null;
  deleted_by: IdentitySummary | null;
  deleted_at: string | null;
  owner_department: {
    id: number;
    code: string;
    name: string;
  };
  /** Active people who may read it now. */
  reader_count: number | null;
  /** Departments, roles or people the policy names. */
  audience: AudienceEntry[] | null;
}

export interface AudienceEntry {
  kind: "department" | "role" | "user";
  code: string | null;
  name: string;
}

/** A person who may read a document, and why (GLOBAL or the document's scope). */
export interface Reader extends IdentitySummary {
  via: string;
}

export interface AccessPreview {
  readers: Reader[];
  total_users: number;
}

/** What the current identity can search, per owning department. */
export interface AccessSummary {
  email: string;
  searchable_count: number;
  departments: Array<{
    code: string;
    name: string;
    documents: Array<{ id: number; title: string; status: string }>;
  }>;
}

export interface DocumentDetail extends AdminDocument {
  acl: {
    roles: Array<{ id: number; code: string; name: string }>;
    departments: Array<{ id: number; code: string; name: string }>;
    users: Array<{
      id: number;
      employee_code: string;
      name: string;
      email: string;
      role: string;
      department: string;
    }>;
  };
  readers: Reader[];
  audit_logs: Array<{
    id: number;
    action: string;
    actor: IdentitySummary | null;
    details: Record<string, unknown>;
    created_at: string;
  }>;
  filesystem: {
    path: string | null;
    relative_path: string;
    exists: boolean;
    size_bytes: number;
  };
}

export interface PolicyOptions {
  roles: Array<{
    id: number;
    code: string;
    name: string;
    is_global_access: boolean;
  }>;
  departments: Array<{
    id: number;
    code: string;
    name: string;
  }>;
  users: Array<{
    id: number;
    employee_code: string;
    name: string;
    email: string;
    role: string;
    department: string;
  }>;
}

export interface IngestionStatus {
  running: boolean;
  queue_depth: number;
  active_job: {
    action: string;
    document_id: number;
  } | null;
  last_error: string | null;
  last_finished_at: number | null;
}

/* Evals (GET /api/evals/latest). Rates are 0-1, null when unmeasured. */

export interface RetrievalMethodScore {
  method: string;
  hit_at_1: number | null;
  hit_at_3: number | null;
  hit_at_5: number | null;
  hit_at_8: number | null;
  recall: number | null;
  mrr: number | null;
  leaked_chunks: number;
  denied_hits: number;
}

export interface RetrievalEval {
  run_at: string;
  file: string;
  top_k: number;
  candidate_k: number;
  questions: number;
  pairs: number;
  allowed_pairs: number;
  denied_pairs: number;
  methods: RetrievalMethodScore[];
  by_style: Array<{ style: string; pairs: number; hit_at_1: number | null; hit_at_8: number | null; mrr: number | null }>;
  control_denied_pairs: number;
  control_would_find: number;
  acl_mismatches: number;
  changed_since: boolean;
}

export type EvalExpected = "answer" | "refuse" | "no_answer";
export type EvalVerdict = "correct" | "missed" | "refused_allowed" | "refused" | "not_refused" | "leak";

export interface EvalPair {
  case: string;
  role: string;
  question: string;
  style: string;
  relevant: string[];
  expected: EvalExpected;
  verdict: EvalVerdict;
  answer: string;
  citations: Array<{ source_id: string; document: string }>;
  facts_stated: number;
  facts_total: number;
  reached_model: boolean;
  latency_ms: number | null;
}

export interface EndToEndEval {
  run_at: string;
  file: string;
  model: string | null;
  top_k: number;
  pairs: number;
  llm_calls: number;
  total_tokens: number;
  errors: number;
  allowed_pairs: number;
  correct: number | null;
  fact_recall: number | null;
  cites_answer_document: number | null;
  refused_although_allowed: number;
  by_style: Array<{ style: string; pairs: number; correct: number | null }>;
  denied_pairs: number;
  leaked_facts: number;
  refused_cleanly: number | null;
  not_in_corpus_pairs: number;
  not_in_corpus_refused: number | null;
  restricted_citations: number;
  restricted_retrievals: number;
  results: EvalPair[];
  changed_since: boolean;
}

export interface EvalsReport {
  retrieval: RetrievalEval | null;
  end_to_end: EndToEndEval | null;
  unscored_run: boolean;
}

/** GET /api/auth/session. `required` is false when the server has no APP_PASSWORD. */
export interface SessionStatus {
  required: boolean;
  signed_in: boolean;
}
