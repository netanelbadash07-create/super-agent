// Minimal SQL interface so the same logic runs on the phone (expo-sqlite)
// and in tests (node:sqlite).
export type SqlValue = string | number | null;

export interface Db {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlValue[]): Promise<{ lastId: number; changes: number }>;
  all<T = any>(sql: string, params?: SqlValue[]): Promise<T[]>;
  get<T = any>(sql: string, params?: SqlValue[]): Promise<T | null>;
}

export type TaskStatus = 'todo' | 'doing' | 'paused' | 'done' | 'blocked' | 'cancelled' | 'failed';
export const PROJECT_STATUSES = ['new', 'planning', 'waiting_approval', 'in_progress', 'testing', 'stuck', 'done', 'failed', 'paused'] as const;
export type ProjectStatus = typeof PROJECT_STATUSES[number];
export type RunStatus = 'running' | 'waiting_approval' | 'done' | 'failed' | 'cancelled';
export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'executed' | 'failed' | 'cancelled';

export const SPACES = ['personal', 'work', 'business'] as const;
export type Space = typeof SPACES[number];
export const SPACE_HE: Record<Space, string> = { personal: 'אישי', work: 'עבודה', business: 'עסק' };
export interface Project { id: number; name: string; goal: string; status: string; created_at: string; updated_at: string; space: Space }
export interface Task {
  id: number; project_id: number | null; title: string; details: string; status: TaskStatus;
  priority: number; depends_on: string; due: string | null; created_at: string; updated_at: string;
  assignee: string; success_criteria: string;
  expected_result: string; actual_result: string; files: string; parent_id: number | null;
  /** 1 when this task marks a milestone of its project. */
  milestone: number;
}
export interface TaskLog { id: number; task_id: number; text: string; created_at: string }
export interface Message { id: number; conversation_id: number; role: 'user' | 'assistant' | 'system'; text: string; run_id: number | null; created_at: string }
export interface Conversation { id: number; title: string; created_at: string; updated_at: string; project_id: number | null; archived: number }
export interface Memory { id: number; kind: string; content: string; created_at: string; project_id: number | null }
export interface Approval {
  id: number; run_id: number | null; tool: string; args: string; summary: string; risk: string;
  status: ApprovalStatus; result: string | null; created_at: string; decided_at: string | null;
  level: number; impact: string; decided_by: string | null;
}
export interface AgentRun {
  id: number; conversation_id: number | null; goal: string; status: RunStatus; state: string;
  plan: string; error: string | null; ai_generations: number; created_at: string; updated_at: string;
}
export interface AgentStep {
  id: number; run_id: number; kind: string; tool: string | null; input: string; output: string;
  ok: number; verified: number; detail: string; created_at: string;
}
export interface Job {
  id: number; type: string; payload: string; status: JobStatus; attempts: number;
  checkpoint: string; log: string; error: string | null; ref_id: number | null; created_at: string; updated_at: string;
}
export interface BuilderProject {
  id: number; name: string; description: string; spec: string; status: string;
  current_version: number; created_at: string; updated_at: string;
}
export interface BuilderFile { id: number; project_id: number; version: number; path: string; content: string }
export interface DocumentRow { id: number; title: string; format: string; content: string; created_at: string; project_id: number | null; version: number }
export interface Connection { service: string; status: 'connected' | 'error' | 'disconnected'; account: string; last_check: string | null; last_error: string | null }
export interface ConnectorUsageRow { id: number; connector: string; kind: string; action: string; ok: number; latency_ms: number; ref_id: string; detail: string; created_at: string }
export interface ConnectorUsageSummary { count: number; okCount: number; lastAt: string | null; lastAction: string | null; lastRefId: string | null; lastLatencyMs: number | null }
export interface ActivityRow { id: number; kind: string; text: string; created_at: string }
export interface Client { id: number; name: string; phone: string; email: string; notes: string; created_at: string }
export interface Txn { id: number; kind: 'income' | 'expense'; amount: number; category: string; client_id: number | null; note: string; date: string; created_at: string }
export interface Automation { id: number; name: string; kind: 'daily' | 'on_open'; time: string; prompt: string; enabled: number; last_run: string | null; notification_id: string | null; created_at: string }
