import type { MatchResult, Status } from "./types";

const FLAG: Record<string, { text: string; tone: string }> = {
  name_probably_same: { text: "Name: probably same", tone: "amber" },
  name_different: { text: "Name: different", tone: "red" },
  name_low_confidence: { text: "Name: low confidence", tone: "grey" },
  duplicate_photo: { text: "Duplicate photo", tone: "red" },
  dob_different: { text: "Date of birth: different", tone: "red" },
  phone_different: { text: "Phone: different", tone: "red" },
  none: { text: "No issues", tone: "green" },
};

const FIELD_TEXT: Record<string, string> = { name: "Name", date_of_birth: "Date of birth", address: "Address", phone: "Phone", aadhaar: "Aadhaar no." };
const RESULT_TEXT: Record<string, [string, string]> = { different: ["different", "red"], probably_same: ["probably same", "amber"], low_confidence: ["unclear", "grey"] };

function generic(flag: string) {
  for (const r of Object.keys(RESULT_TEXT)) {
    if (flag.endsWith("_" + r)) {
      const field = flag.slice(0, -(r.length + 1));
      if (FIELD_TEXT[field]) return { text: `${FIELD_TEXT[field]}: ${RESULT_TEXT[r][0]}`, tone: RESULT_TEXT[r][1] };
    }
  }
  return null;
}

export function FlagChip({ flag }: { flag: string }) {
  const f = FLAG[flag] ?? generic(flag) ?? { text: flag.replace(/_/g, " "), tone: "grey" };
  return <span className={`ofc-chip ofc-chip-${f.tone}`}>{f.text}</span>;
}

const RESULT: Record<MatchResult, { text: string; tone: string }> = {
  same: { text: "Same", tone: "green" },
  probably_same: { text: "Probably same", tone: "amber" },
  different: { text: "Different", tone: "red" },
  low_confidence: { text: "Low confidence", tone: "grey" },
};

export function ResultBadge({ result }: { result: MatchResult }) {
  const r = RESULT[result] ?? { text: result, tone: "grey" };
  return <span className={`ofc-badge ofc-chip-${r.tone}`}>{r.text}</span>;
}

const STATUS: Record<Status, { text: string; tone: string }> = {
  draft: { text: "Draft", tone: "grey" },
  submitted: { text: "Submitted", tone: "blue" },
  pack_ready: { text: "Pack ready", tone: "blue" },
  approved: { text: "Approved", tone: "green" },
  returned: { text: "Returned", tone: "amber" },
};

export function StatusBadge({ status }: { status: Status }) {
  const s = STATUS[status] ?? { text: status, tone: "grey" };
  return <span className={`ofc-chip ofc-chip-${s.tone}`}>{s.text}</span>;
}

export const SOURCE_LABEL: Record<string, string> = {
  aadhaar: "Aadhaar",
  aadhaar_dob: "Aadhaar (date of birth)",
  ration_card: "Ration card",
  property_tax_record: "Property tax record",
  patta: "Patta",
  birth_certificate: "Birth certificate",
  voice: "Voice",
  voter_id: "Voter ID",
  date_of_birth: "Date of birth",
  phone: "Phone number",
  aadhaar_last4: "Aadhaar (last 4)",
  typed: "Typed",
  document: "Document",
};

export const label = (k: string) => SOURCE_LABEL[k] ?? k.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
