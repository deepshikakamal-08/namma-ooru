export type Status = "draft" | "submitted" | "pack_ready" | "approved" | "returned";
export type MatchResult = "same" | "probably_same" | "different" | "low_confidence";

export interface InboxItem {
  id: string;
  ref_no: string;
  service: string;
  applicant: string;
  submitted_at: string;
  flags: string[];
}

export interface CheckItem {
  field: string;
  values: { source: string; value: string | number }[];
  result: MatchResult;
  score?: number;
  reason?: { ta: string; en: string };
}

export interface AppDocument {
  doc_type: string;
  signed_url: string | null;
  extracted?: { name?: string; aadhaar_last4?: string; [k: string]: unknown };
}

export interface ApplicationDetail {
  id: string;
  ref_no: string;
  service: string;
  applicant: string;
  status: Status;
  submitted_at: string;
  answers: Record<string, { value: string | number; source: string }>;
  check_result: { overall: string; items: CheckItem[] } | null;
  documents: AppDocument[];
  history: { event: string; at: string }[];
}

export interface ActivityItem {
  id: number;
  at: string;
  action: string;
  who: string;
  role: "Officer" | "Admin" | "Super admin" | "Resident";
  member: string | null;
  ref_no: string | null;
  service: string | null;
  target?: string | null;
}

export interface ReturnReason {
  code: string;
  text: { ta: string; en: string };
}

export type StaffRole = "panchayat" | "admin" | "superadmin";

export interface Session {
  token: string;
  email: string;
  role: StaffRole;
}

export class ApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 0) {
    super(message);
    this.code = code;
    this.status = status;
  }
}
