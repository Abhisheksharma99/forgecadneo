// ─── Reddit Match ───────────────────────────────────────────────────────────
export interface RedditMatch {
  id: string;
  title: string;
  subreddit: string;
  url: string;
  author: string;
  score: number;
  num_comments: number;
  selftext_preview: string;
  matched_keyword: string;
  created_utc: number;
  hours_old: number;
  found_at: string;
}

// ─── Daily Metric ───────────────────────────────────────────────────────────
export interface DailyMetric {
  date: string;
  reddit_post_karma: number | null;
  reddit_comment_karma: number | null;
  reddit_total_karma: number | null;
  website_status: string;
  website_response_ms: number | null;
  reddit_matches_count: number;
  posts_scheduled: number;
  posts_published: number;
}

// ─── Content Post ───────────────────────────────────────────────────────────
export type ContentPostStatus = "pending" | "scheduled" | "posted";

export interface ContentPost {
  number: number;
  title: string;
  status: ContentPostStatus;
  platforms: string[];
  scheduled: string;
  twitter: string;
  linkedin: string;
  hashtags: string;
}

// ─── Directory Entry ────────────────────────────────────────────────────────
export type DirectoryStatus =
  | "pending"
  | "submitted"
  | "approved"
  | "rejected"
  | "live";

export interface DirectoryEntry {
  number: number;
  name: string;
  url: string;
  status: DirectoryStatus;
  submitted: string;
  notes: string;
  category: string;
}

// ─── n8n Workflow ───────────────────────────────────────────────────────────
export interface N8nWorkflow {
  id: string;
  name: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  nodes: N8nNode[];
  tags: N8nTag[];
}

export interface N8nNode {
  id: string;
  name: string;
  type: string;
  position: [number, number];
}

export interface N8nTag {
  id: string;
  name: string;
}

export interface N8nWorkflowListResponse {
  data: N8nWorkflow[];
  nextCursor: string | null;
}

// ─── n8n Execution ──────────────────────────────────────────────────────────
export interface N8nExecution {
  id: number;
  finished: boolean;
  mode: string;
  startedAt: string;
  stoppedAt: string | null;
  workflowId: string;
  workflowName?: string;
  status: "success" | "error" | "running" | "waiting" | "unknown";
}

export interface N8nExecutionListResponse {
  data: N8nExecution[];
  nextCursor: string | null;
}

// ─── API Response Wrapper ───────────────────────────────────────────────────
export interface ApiResponse<T> {
  data: T;
  error?: string;
}

export interface ApiError {
  error: string;
  details?: string;
}
