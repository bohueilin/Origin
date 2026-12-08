// How /verify lays out a report's lines (plain ESM, so scripts/verify-record.mjs prints the same
// groups): every failed line stays open, in the report's order, and so do the stated and recomputed
// digests a failed digest prints; passed checks and everything else (lines that say what was not
// checked, and information lines) fold into two groups. The report is not reordered or changed.
import { KIND_LABELS } from './detect.mjs'

export const GROUP_TITLES = { checked: 'Checked', notes: 'Not checked, and notes' }

// The two values a failed digest prints (the report gives them only then).
export const isDigestValue = (line) => line.label === 'stated digest' || line.label === 'recomputed digest'

export function groupReport(report) {
  const { lines } = report
  const open = (line) => line.tone === 'bad' || isDigestValue(line)
  return {
    open: lines.filter(open),
    checked: lines.filter((line) => line.tone === 'ok'),
    notes: lines.filter((line) => !open(line) && line.tone !== 'ok'),
  }
}

// Each format's name and its verdict codes in plain words, as /verify prints them. Kept here so
// the page and scripts/verify-record.mjs name a code with the same words.
export const FORMAT_NAMES = {
  action_run_evidence: 'Action/Run Evidence', sigil: 'Origin Attestation', credential: 'Crucible credential',
  receipt: 'ScoreReceipt', trace: 'Episode trace', inclusion: 'Merkle inclusion proof',
}
export const VERDICT_CODES = {
  sigil: [[0, 'valid'], [1, 'payload tampered'], [2, 'signature invalid'], [3, 'wrong signer'], [4, 'malformed']],
  credential: [[0, 'valid'], [3, 'tamper'], [4, 'drift']],
  receipt: [[0, 'self-consistent'], [3, 'tampered']],
  trace: [[0, 'intact'], [2, 'chain tamper']],
}

// The words a code stands for in /verify's guide; undefined for a code the kind does not list.
export const codeWord = (kind, code) => (VERDICT_CODES[kind] ?? []).find(([n]) => n === code)?.[1]

// A code read beside its format, as "Origin Attestation code 1: payload tampered".
export function codeWords(kind, code) {
  const word = codeWord(kind, code)
  return `${FORMAT_NAMES[kind] ?? KIND_LABELS[kind]} code ${code}${word ? `: ${word}` : ''}`
}

// A report line's label as the page shows it: "code N" is read out with its words.
export function lineLabel(kind, label) {
  const code = label.match(/^code (\d+)$/)
  return code ? codeWords(kind, Number(code[1])) : label
}
