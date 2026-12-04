export type Role = "owner" | "collaborator" | "viewer";
export type Stage = "title_abstract" | "full_text";
export type Decision = "include" | "maybe" | "exclude";

export interface Review {
  id: string;
  title: string;
  description: string;
  review_type: string;
  domain: string;
  owner_id: string;
  blind_mode: boolean;
  include_keywords: string[];
  exclude_keywords: string[];
  exclusion_reasons: string[];
  labels: string[];
  criteria: string;
  prisma_overrides: Record<string, number | string>;
  created_at: string;
  updated_at: string;
}

export interface Member {
  user_id: string;
  email: string;
  full_name: string | null;
  role: Role;
  joined_at: string;
}

export interface Invite {
  id: string;
  review_id: string;
  email: string;
  role: Role;
  message: string;
  created_at: string;
  accepted_at: string | null;
}

export interface Batch {
  id: string;
  review_id: string;
  filename: string;
  format: string;
  source: string;
  record_count: number;
  created_at: string;
}

export interface Article {
  id: string;
  review_id: string;
  batch_id: string | null;
  seq: number;
  title: string;
  abstract: string;
  authors: string[];
  journal: string;
  year: number | null;
  pub_date: string;
  volume: string;
  issue: string;
  pages: string;
  doi: string;
  pmid: string;
  url: string;
  keywords: string[];
  publication_type: string;
  language: string;
  publisher: string;
  dup_status: "deleted" | null;
  pdf_path: string | null;
  pdf_name: string | null;
  pdf_source: string | null;
  in_extraction: boolean;
  extraction_status: "not_started" | "in_progress" | "completed";
  in_rob: boolean;
  created_at: string;
}

export interface DecisionRow {
  review_id: string;
  article_id: string;
  user_id: string;
  stage: Stage;
  decision: Decision;
  reasons: string[];
  updated_at: string;
}

export interface FinalDecision {
  review_id: string;
  article_id: string;
  stage: Stage;
  decision: Decision;
  reasons: string[];
}

export interface LabelRow {
  review_id: string;
  article_id: string;
  label: string;
  user_id: string;
}

export interface Note {
  id: string;
  review_id: string;
  article_id: string;
  user_id: string;
  stage: Stage;
  body: string;
  created_at: string;
}

export interface DupPair {
  id: string;
  review_id: string;
  a_id: string;
  b_id: string;
  score: number;
  status: "unresolved" | "not_duplicate" | "resolved";
  kept_id: string | null;
}

export type AnswerType = "text" | "long_text" | "number" | "single_choice" | "multi_choice" | "yes_no" | "date";

export interface Question {
  id: string;
  review_id: string;
  group_name: string;
  column_title: string;
  question: string;
  answer_type: AnswerType;
  options: string[];
  required: boolean;
  position: number;
}

export interface Answer {
  review_id: string;
  article_id: string;
  question_id: string;
  answers: string[];
}

export interface RobAssessment {
  review_id: string;
  article_id: string;
  tool: string;
  variant: string;
  answers: Record<string, string>;
  judgements: Record<string, string>;
  overall: string;
  status: "in_progress" | "completed";
}

export const ARTICLE_COLUMNS =
  "id,review_id,batch_id,seq,title,abstract,authors,journal,year,pub_date,volume,issue,pages,doi,pmid,url,keywords,publication_type,language,publisher,dup_status,pdf_path,pdf_name,pdf_source,in_extraction,extraction_status,in_rob,created_at";
