import type { ApplicationDetail, ReturnReason } from "./types";

// Mock data for the officer screens. Scores are ILLUSTRATIVE until the ML model is connected.
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

export const mockReasons: ReturnReason[] = [
  { code: "DOC_UNCLEAR", text: { en: "Document is not clear", ta: "ஆவணம் தெளிவாக இல்லை" } },
  { code: "NAME_MISMATCH", text: { en: "Name does not match", ta: "பெயர் பொருந்தவில்லை" } },
  { code: "DOC_MISSING", text: { en: "Document is missing", ta: "ஆவணம் இல்லை" } },
  { code: "VISIT_OFFICE", text: { en: "Please visit the office", ta: "அலுவலகத்திற்கு வரவும்" } },
];

const placeholder = (label: string) =>
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='320' height='200'><rect width='100%' height='100%' fill='#eef2ef'/><rect x='12' y='12' width='296' height='176' rx='10' fill='none' stroke='#9bb5a8' stroke-dasharray='6 5'/><text x='50%' y='50%' font-family='sans-serif' font-size='16' fill='#4b6b5c' text-anchor='middle' dominant-baseline='middle'>${label} (sample)</text></svg>`
  );

export const mockApps: Record<string, ApplicationDetail> = {
  a1: {
    id: "a1",
    ref_no: "NO-2026-00112",
    service: "Property name transfer",
    applicant: "Lakshmi S",
    status: "submitted",
    submitted_at: minutesAgo(40),
    answers: {
      name: { value: "Lakshmi", source: "voice" },
      age: { value: 58, source: "voice" },
      address: { value: "Kulithalai, Karur district", source: "typed" },
    },
    check_result: {
      overall: "needs_attention",
      items: [
        {
          field: "name",
          values: [
            { source: "aadhaar", value: "Lakshmi S" },
            { source: "property_tax_record", value: "Lakshmi S" },
            { source: "voice", value: "Lakshmi S" },
          ],
          result: "same",
          score: 1.0,
          reason: { en: "Matches across documents", ta: "ஆவணங்களில் பொருந்துகிறது" },
        },
        {
          field: "date_of_birth",
          values: [
            { source: "aadhaar", value: "12-03-1968" },
            { source: "voter_id", value: "1966" },
          ],
          result: "different",
          score: 0.0,
          reason: { en: "Year of birth differs: 1968 vs 1966", ta: "பிறந்த ஆண்டு வேறுபடுகிறது: 1968 vs 1966" },
        },
        {
          field: "phone",
          values: [
            { source: "voice", value: "98XXX X4521" },
            { source: "property_tax_record", value: "94XXX X7316" },
          ],
          result: "different",
          score: 0.0,
          reason: { en: "Phone number differs from the house-tax record", ta: "வீட்டு வரி ஆவணத்தில் கைபேசி எண் வேறு" },
        },
      ],
    },
    documents: [
      { doc_type: "aadhaar", signed_url: placeholder("Aadhaar"), extracted: { name: "Lakshmi S", aadhaar_last4: "4821" } },
      { doc_type: "voter_id", signed_url: placeholder("Voter ID"), extracted: { name: "Lakshmi S" } },
    ],
    history: [
      { event: "created", at: minutesAgo(55) },
      { event: "submitted", at: minutesAgo(40) },
    ],
  },
  a2: {
    id: "a2",
    ref_no: "NO-2026-00113",
    service: "Property name transfer",
    applicant: "Lakshmi S",
    status: "submitted",
    submitted_at: minutesAgo(25),
    answers: {
      name: { value: "Lakshmi S", source: "voice" },
    },
    check_result: {
      overall: "needs_attention",
      items: [
        {
          field: "name",
          values: [
            { source: "aadhaar", value: "Lakshmi S" },
            { source: "ration_card", value: "Kavitha R" },
          ],
          result: "different",
          score: 0.12, // illustrative until ML is connected
          reason: { en: "Names do not match", ta: "பெயர்கள் பொருந்தவில்லை" },
        },
      ],
    },
    documents: [
      { doc_type: "aadhaar", signed_url: placeholder("Aadhaar"), extracted: { name: "Lakshmi S", aadhaar_last4: "1234" } },
      { doc_type: "ration_card", signed_url: placeholder("Ration card"), extracted: { name: "Kavitha R" } },
    ],
    history: [{ event: "submitted", at: minutesAgo(25) }],
  },
  a3: {
    id: "a3",
    ref_no: "NO-2026-00114",
    service: "New water connection",
    applicant: "Kavitha R",
    status: "submitted",
    submitted_at: minutesAgo(10),
    answers: {
      name: { value: "Kavitha R", source: "voice" },
    },
    check_result: {
      overall: "ok",
      items: [
        {
          field: "name",
          values: [
            { source: "aadhaar", value: "Kavitha R" },
            { source: "property_tax_record", value: "Kavitha R" },
          ],
          result: "same",
          score: 1.0,
        },
      ],
    },
    documents: [
      { doc_type: "aadhaar", signed_url: placeholder("Aadhaar"), extracted: { name: "Kavitha R", aadhaar_last4: "5678" } },
    ],
    history: [{ event: "submitted", at: minutesAgo(10) }],
  },
};

export function flagsFor(app: ApplicationDetail): string[] {
  const flags: string[] = [];
  for (const it of app.check_result?.items ?? []) {
    if (it.field === "name" && it.result === "probably_same") flags.push("name_probably_same");
    if (it.field === "name" && it.result === "different") flags.push("name_different");
    if (it.field !== "name" && it.result !== "same") flags.push(`${it.field}_${it.result}`);
  }
  return flags;
}
