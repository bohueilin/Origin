// How /verify lays out a report's lines (plain ESM, so a terminal printer can share it): every
// failed line stays open, in the report's order; passed checks and everything else (lines that
// say what was not checked, and information lines) fold into two groups. The report is not
// reordered or changed.
export const GROUP_TITLES = { checked: 'Checked', notes: 'Not checked, and notes' }

export function groupReport(report) {
  const { lines } = report
  return {
    open: lines.filter((line) => line.tone === 'bad'),
    checked: lines.filter((line) => line.tone === 'ok'),
    notes: lines.filter((line) => line.tone !== 'bad' && line.tone !== 'ok'),
  }
}
