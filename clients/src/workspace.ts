import { buildDemoWorkspace } from "../../frontend/lib/server/demo-data";

export const stages = [
  "Applied",
  "Testing",
  "Completed",
  "Shortlisted",
  "Rejected",
] as const;
export type Stage = (typeof stages)[number];
export type Candidate = {
  id: string;
  name: string;
  email: string;
  skills: string;
  stage: Stage;
  resume: number | null;
  assessment: number | null;
  notes: string;
  evidence: string;
};
export type Role = {
  id: string;
  title: string;
  location: string;
  active: boolean;
  people: Candidate[];
};
export type Workspace = { name: string; roles: Role[]; history: string[] };
export type Session = { workspace: Workspace; key?: CryptoKey; salt?: string };

export function sample(): Session {
  const seed = buildDemoWorkspace();
  return {
    workspace: {
      name: seed.company_name,
      history: [],
      roles: seed.jobs.map((job) => ({
        id: job.id,
        title: job.title,
        location: job.location,
        active: true,
        people: seed.leaderboards[job.id].candidates.map((c) => ({
          id: c.id,
          name: c.candidate_name,
          email: c.candidate_email,
          stage: c.stage,
          resume: c.match_score,
          assessment:
            c.assessment_status === "graded" ? c.technical_score : null,
          skills: c.extracted_skills.join(", "),
          notes: "",
          evidence: [
            c.strongest_project,
            c.grading_feedback,
            ...c.question_evaluations.map((q) =>
              [q.question, q.answer, q.critique].join("\n"),
            ),
          ]
            .filter(Boolean)
            .join("\n\n"),
        })),
      })),
    },
  };
}

export function score(person: Candidate) {
  return person.resume === null || person.assessment === null
    ? null
    : Math.round((person.resume * 0.4 + person.assessment * 0.6) * 10) / 10;
}

export const storageKey = "veltrixhire.offline.v1";
const encoder = new TextEncoder();
function encode(data: Uint8Array) {
  const chunks: string[] = [];
  for (let offset = 0; offset < data.length; offset += 8192) {
    chunks.push(String.fromCharCode(...data.subarray(offset, offset + 8192)));
  }
  return btoa(chunks.join(""));
}
const decode = (value: string) =>
  Uint8Array.from(atob(value), (c) => c.charCodeAt(0));

export async function openWorkspace(
  passphrase: string,
  name: string,
  encrypted: string | null,
): Promise<Session> {
  const envelope = encrypted ? JSON.parse(encrypted) : null;
  const salt = envelope
    ? decode(envelope.salt)
    : crypto.getRandomValues(new Uint8Array(16));
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  const workspace = envelope
    ? JSON.parse(
        new TextDecoder().decode(
          await crypto.subtle.decrypt(
            { name: "AES-GCM", iv: decode(envelope.iv) },
            key,
            decode(envelope.data),
          ),
        ),
      )
    : { name, roles: [], history: [] };
  return { workspace, key, salt: encode(salt) };
}

export async function save(session: Session) {
  if (!session.key) return;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    session.key,
    encoder.encode(JSON.stringify(session.workspace)),
  );
  localStorage.setItem(
    storageKey,
    JSON.stringify({
      salt: session.salt,
      iv: encode(iv),
      data: encode(new Uint8Array(data)),
    }),
  );
}
