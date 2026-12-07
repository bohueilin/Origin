// Type surface for detect.mjs — the /verify detection + verification core.
// Hand-written declarations (the runtime is plain .mjs, shared with the Node
// self-test), same discipline as the @origin/verifier-core .d.mts files.

export type ArtifactKind = 'action_run_evidence' | 'sigil' | 'credential' | 'receipt' | 'trace' | 'inclusion' | 'unknown'

export type ReportTone = 'ok' | 'bad' | 'info'

export interface ReportLine {
  tone: ReportTone
  label: string
  text: string
}

/**
 * The stated result of an Action/Run record, shown above the log: reproduced (a 1.1.0 record whose
 * replay matches), outside (the same, past its freshness window or dated in the future; shown
 * greyed), mismatch, unavailable (a battery or oracle this verifier does not ship; no counts), or
 * absent (a 1.0.0 record states none).
 */
export interface ReportResult {
  status: 'reproduced' | 'outside' | 'mismatch' | 'unavailable' | 'absent'
  /** Bold lead-in, when the block has one. */
  label: string | null
  text: string
  /** "Not tested: …" beside a reproduced result; null otherwise. */
  notTested: string | null
}

export interface VerifyReport {
  kind: ArtifactKind
  ok: boolean
  verdict: 'VALID' | 'VOID' | 'UNTRUSTED' | 'UNRECOGNIZED'
  /** The SDK verdict code where the verifier defines one (Sigil 0–4, credential 0/3/4, receipt 0/3, trace 0/2); null otherwise, including a TR-A002 check that fails on an intact chain. */
  code: number | null
  headline: string
  lines: ReportLine[]
  /** Action/Run only: the stated result, once structure, digest and signature pass; null when hidden, including reproduced counts on a record that states itself stale or unknown. */
  result?: ReportResult | null
  /** Action/Run only: the first check that failed (it picks the headline and the VOID scope note); null when none did. */
  failed?: { check: 'structure' | 'digest' | 'signature' | 'freshness' | 'replay'; text: string } | null
  /** Action/Run only: `evidence_digest` as the record states it, and the digest recomputed here from its other fields (null when it cannot be computed). */
  digest?: { stated: string; recomputed: string | null }
  /** What this format's verdict means, printed beside VALID and UNTRUSTED only; null otherwise. */
  formatScope?: string | null
  /** The honest offline scope: what this verdict does and does not prove. */
  scope: string
}

/** The published TR-A002 final_digest (also in public/proof/tr-a002-summary.json; a test keeps them equal). */
export const TR_A002_FINAL_DIGEST: string
/** The class of a trace's artifact name (Release 8, O20); an unsupported name carries the line the report fails it with. */
export function classifyTraceName(name: unknown): { class: 'absent' | 'unsupported' | 'reserved' | 'lookalike' | 'ordinary'; reason?: string }
export const KIND_LABELS: Record<ArtifactKind, string>

/** Thrown by verifyArtifact for a record it cannot check: a fixed sentence, plus the engine's own words when there are any. */
export class NotVerifiable extends Error {
  constructor(message: string, detail?: string | null)
  detail: string | null
}

export function detectArtifact(value: unknown): ArtifactKind
export function parseArtifact(text: string): { ok: true; value: unknown } | { ok: false; error: string }
export function verifyArtifact(value: unknown, opts?: { expectedThumbprint?: string; expectedThumbprints?: Record<string, Record<number, string>>; now?: string | number | Date; /** How the freshness lines name the clock `now` came from; "this device's clock" unless given. */ clockName?: string }): Promise<VerifyReport>
export function tamperArtifact(kind: ArtifactKind, artifact: unknown): { value: unknown; note: string }
