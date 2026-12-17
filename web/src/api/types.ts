// Types des réponses de l'API du portail (voir portal/serial.py).

export type VerdictCode =
  | 'reussi' | 'bloque_captcha' | 'bloque_element' | 'bloque_page' | 'bloque_info' | 'bloque_autre'
  | 'fausse_reussite' | 'a_verifier' | 'limite_etapes' | 'echec_revu' | 'erreur_technique' | 'annule' | ''

export type RunStatus = 'queued' | 'running' | 'done' | 'error' | 'canceled'
export type SafetyLevel = 'lecture_seule' | 'jusqu_au_seuil' | 'transactionnel'

export interface Catalog {
  verdicts: Record<string, string>
  valid_verdicts: string[]
  safety_levels: Record<SafetyLevel, string>
  safety_rules: Record<SafetyLevel, string>
  templates: { id: string; label: string; safety: SafetyLevel; max_steps: number; instruction: string }[]
  cron_presets: { label: string; cron: string }[]
  issue_kinds: Record<string, string>
  timezone: string
}

export interface Problem { code: string; message: string; task?: string }

export interface TaskScore {
  task_id: number; task: string; importance: number; score: number | null; grade: string | null
  regression: { type: string; message: string; launch_id: number } | null
  runs: number; valid: number; rate: number | null; reliability: string; to_review: number
}

export interface SiteScore {
  site_id: number; site: string; kind: string; score: number | null; grade: string | null; provisional: boolean
  tasks: TaskScore[]; regressions: number; trend: { date: string; score: number }[]
  runs: number; valid: number; rate: number | null; ci_low: number | null; ci_high: number | null
  reliability: string; false_success: number; cost: number; last_run_at: string | null
}

export interface Site {
  id: number; name: string; base_url: string; kind: 'web' | 'demo'; ownership: 'tiers' | 'proprietaire'
  demo_traps: Record<string, boolean> | null; notes: string; created_at: string; archived: boolean
  tasks?: number | Task[]; score?: number | null | SiteScore; grade?: string | null; rate?: number | null; runs?: number
  reliability?: string | null; regressions?: number; provisional?: boolean; last_run_at?: string | null
  trend?: { date: string; score: number }[]; schedules?: Schedule[]; last_run_id?: number | null
}

export interface Task {
  id: number; site_id: number; site: string | null; name: string; template: string; start_url: string
  instruction: string; test_data: Record<string, string>; success_url_contains: string; success_text_contains: string[]
  safety_level: SafetyLevel; safety_label: string; stop_point: string; importance: number; max_steps: number | null
  runs_per_agent: number; agent_ids: number[]; consent_by: string; consent_date: string; consent_expires: string
  own_email_ack: boolean; created_at: string; updated_at: string; archived: boolean
  problems?: Problem[]; agent_instruction?: string
}

export interface Aggregate {
  runs: number; valid: number; ok: number; rate: number | null; ci_low: number | null; ci_high: number | null
  reliability: 'indicatif' | 'fiable' | 'publiable'; false_success: number; to_review: number; tech_errors: number
  cost: number; cost_per_success: number | null; avg_steps: number | null; median_steps: number | null
  avg_duration: number | null; verdict_mix: Record<string, number>; dominant_failure: string | null
}

export interface Agent {
  id: number; name: string; provider: string; model_id: string; screenshot: boolean; max_tokens: number; price_in: number
  price_out: number; enabled: boolean; source: string; perception: string; archived: boolean
  stats?: (Aggregate & { key: number; label: string }) | null
}

export interface RunSummary {
  id: number; launch_id: number; status: RunStatus; attempt: number; retry_of: number | null
  site_id: number; site: string; site_kind: string; task_id: number; task: string; agent_id: number; agent: string
  model_id: string; provider: string; perception: string; verdict_code: VerdictCode; verdict_label: string; verdict_by: string
  judge_confidence: number | null; disagreement: boolean; n_steps: number; max_steps: number | null
  cost_usd: number; duration_s: number; queued_at: string; started_at: string | null; finished_at: string | null
  heartbeat_at: string | null; cancel_requested: boolean; error: string; final_capture: string | null
  position?: number
}

export interface Step {
  n: number; url: string; action: string; params: Record<string, unknown>; reason: string; result: string
  is_error: boolean; duration_s: number; t_start: number; screenshot: string | null
}

export interface ProofItem {
  idx: number; source: string; quote: string; explanation: string; verified: boolean; found_in: string
  step_n: number | null; capture: string | null
}

export interface IssueItem {
  page: string; kind: string; label: string; element: string; sample: string; occurrences: number
  severity: 'bloquant' | 'élevé' | 'moyen'; advice: string
}

export interface RunDetail extends RunSummary {
  queue_position: number | null; objective: string; agent_instruction: string; start_url: string; safety_level: string
  outcome: { fin: string; motif: string; details: string }
  judge: { verdict: string; confidence: number | null; goal: string; reasoning: string; note: string; model_id: string } | null
  criteria: { ok: boolean | null; check: { url_ok?: boolean; textes_manquants?: string[] }; url_contains: string; text_contains: string[] }
  tokens: { agent_in: number; agent_out: number; judge_in: number; judge_out: number }
  final_url: string; video: string | null; end_card_seconds: number
  steps: Step[]; proofs: ProofItem[]; issues: IssueItem[]
}

export interface Budget {
  today: number; month: number; daily_budget: number; monthly_budget: number; remaining_today: number; remaining_month: number
}

export interface QueueState {
  paused: boolean; pause_reason: string; running_run_id: number | null; budget: Budget
  running: RunSummary[]; queued: RunSummary[]; queued_total: number
}

export interface Estimate {
  runs: number; runs_per_pair: number; likely_usd: number; worst_usd: number; needs_confirmation: boolean
  over_budget: boolean; budget: Budget; problems: Problem[]
  pairs: { task_id: number; task: string; agent_id: number; agent: string; likely: number; worst: number; basis: string }[]
}

export interface Launch {
  id: number; trigger: 'manuel' | 'planifie' | 'import'; schedule_id: number | null; label: string; status: string
  estimated_cost: number; created_at: string; finished_at: string | null
  runs?: number | RunSummary[]; done?: number; ok?: number; cost?: number; first_run_id?: number
}

export interface Schedule {
  id: number; name: string; cron: string; timezone: string; enabled: boolean; runs_per_pair: number
  task_ids: number[]; agent_ids: number[]; paused_reason: string; paused_at: string | null
  last_fired_at: string | null; last_fire_status: string; next_run_at: string | null; created_at: string
  description?: string; tasks?: { id: number; name: string; site: string }[]; agents?: { id: number; name: string }[]
  monthly?: { fires_per_month: number; runs_per_fire: number; cost_per_fire: number; monthly_runs: number; monthly_cost: number } | null
}

export interface Overview extends Aggregate {
  previous: { runs: number; rate: number | null; cost: number; valid: number }
  verified_share: number | null; disagreements: number; top_blocker: string | null; top_blocker_count: number
}

export interface BreakdownRow extends Aggregate { key: string | number; label: string }

export interface Series { key: string | number; label: string; points: { date: string; runs: number; valid: number; ok: number; rate: number | null; cost: number }[] }

export interface Matrix {
  rows: { key: number | string; label: string }[]; cols: { key: number | string; label: string }[]
  cells: { row: number | string; col: number | string; runs: number; valid: number; ok: number; rate: number | null; reliability: string; dominant_failure: string | null; median_steps: number | null; cost_per_success: number | null; avg_duration: number | null }[]
}

export interface IssueStats {
  kinds: { kind: string; label: string; severity: 'bloquant' | 'élevé' | 'moyen'; advice: string; sites: string[]; runs: number; occurrences: number; examples: { site: string; page: string; element: string; sample: string; run_id: number }[] }[]
  by_site: { kind: string; site_id: number; site: string; occurrences: number; runs: number }[]
}

export interface Costs {
  per_day: { date: string; cost: number }[]; per_agent: { label: string; cost: number }[]
  per_trigger: { label: string; cost: number }[]; total: number
}

export interface SettingsInfo {
  config_path: string; default_provider: string
  providers: Record<string, { type: string; aws_profile?: string; region?: string; base_url?: string; api_key_env?: string }>
  judge: { enabled: boolean; provider: string; model_id: string; min_confidence: number; price_input_per_mtok: number; price_output_per_mtok: number }
  run: Record<string, number | boolean>; report: Record<string, number | boolean>
  portal: Record<string, unknown>; data_dir: string; demo_url: string
}

export interface ProviderModel { id: string; name: string; vendor: string }

export interface ProviderInfo {
  id: string; type: 'bedrock' | 'anthropic' | 'openai' | 'openai_compatible'; label: string
  ok: boolean; detail: string; default: boolean; judge: boolean
}
