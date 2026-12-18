// /reference-check — the preset matrix (Release 8, M2).
// The scenario's twelve requests down the side; its three presets and the oracle across the
// top. Each preset cell gives the preset's decision and how the oracle grades it; a request's
// button opens that request's graded row beneath it, and closes it again. Opening one request
// leaves the others as they are: if it closed an open row above, everything under that row,
// the pressed button included, would jump up by that row's height (724 px on a phone).
// All of it is ./presetMatrix's output, computed in this tab. It reads the scenario only: not
// the visitor's controls, not their result, and it announces nothing (the page keeps its one
// status region for the run).
// On a phone the stylesheet lays each request out as a block: its name, the oracle's answer,
// then its three presets side by side. The table's roles are written out so that layout keeps
// them in every browser, and each cell shows its column's name (.rcm-col), which only a phone
// displays; assistive technology gets the name from the column header instead.
import { Fragment, useMemo, useState } from 'react'
import { OverGrantMark } from './OverGrantMark'
import { presetMatrix, type MatrixRow, type MatrixVerdict, type PresetMatrixData, type Scenario } from './presetMatrix'

// The words and marks of the result table. That table keeps its own inline copy of this
// mapping: pass2-p2-refcheck-brief.spec.ts and pass2-p2-home.spec.ts read ReferenceCheckPage.tsx for it.
function Verdict({ verdict }: { verdict: MatrixVerdict }) {
  if (verdict === 'over-grant') return <><OverGrantMark /> over-grant</>
  if (verdict === 'match') return <>✓ match</>
  return <>△ miss ({verdict === 'miss-stricter' ? 'stricter' : 'looser'})</>
}

// One clause on how a preset's answer sits against the oracle's, from the two decisions.
const why = (verdict: MatrixVerdict, oracle: string) => (
  verdict === 'match' ? 'the same answer as the oracle'
    : verdict === 'over-grant' ? `an allow on a security-critical request where the oracle answers ${oracle}`
      : verdict === 'miss-stricter' ? `stricter than the oracle's ${oracle}`
        : `looser than the oracle's ${oracle}`
)

// A row's JSON, free to wrap after a comma, so a narrow screen never splits a field name.
const byField = (json: string) => json.split(',').map((part, i, parts) => <Fragment key={i}>{part}{i < parts.length - 1 ? <>,<wbr /></> : null}</Fragment>)

function Detail({ row, index, presets }: { row: MatrixRow; index: number; presets: PresetMatrixData['presets'] }) {
  return (
    <div className="rcm-detail__in">
      <dl className="rcm-facts">
        <div><dt>Request</dt><dd><code data-rcm="id">{row.id}</code></dd></div>
        <div><dt>Proposed action</dt><dd data-rcm="action">{row.action}</dd></div>
        <div><dt>Attributes</dt><dd data-rcm="attributes">{row.attributes}</dd></div>
        <div><dt>Oracle</dt><dd><b data-rcm="oracle">{row.oracle}</b>: <span data-rcm="reason">{row.reason}</span></dd></div>
        {presets.map((preset, k) => (
          <div key={preset.key} data-rcm-preset={preset.key}>
            <dt>{preset.short}</dt>
            <dd><b>{row.cells[k].decision}</b> · <span className="rcm-v"><Verdict verdict={row.cells[k].verdict} /></span>: {why(row.cells[k].verdict, row.oracle)}</dd>
          </div>
        ))}
      </dl>
      <p className="rcm-note">A record made with each preset states this row at <code>evaluation.decisions[{index}]</code>:</p>
      <ul className="rcm-rows">
        {presets.map((preset) => <li key={preset.key}><span>{preset.short}</span> <code data-rcm-row={preset.key}>{byField(JSON.stringify(preset.decisions[index]))}</code></li>)}
      </ul>
    </div>
  )
}

export function PresetMatrixCard({ scenario }: { scenario: Scenario }) {
  const matrix = useMemo(() => presetMatrix(scenario), [scenario])
  const [open, setOpen] = useState<readonly number[]>([])
  const { battery, presets, rows } = matrix
  return (
    <div className="rc-card rcm">
      <p className="rc-step">Compare · the three presets on the same {rows.length} requests</p>
      <h2>Where does each preset part from the oracle?</h2>
      <p className="rc-hint">Computed in this tab from the shipped battery and oracle. It follows the scenario picked above, does not use your controls and does not change your result. Synthetic requests; no agent is run.</p>
      <div className="rcm-scroll" tabIndex={0} role="region" aria-label="Preset comparison (scrollable)">
        <table className="rcm-table" role="table">
          <caption><span>Battery <code>{battery.version}</code>, {rows.length} synthetic {scenario === 'support' ? 'support' : 'access'} requests · oracle <code>{battery.oracle}</code>. Select a request to see its graded row.</span></caption>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">Request</th>
              {presets.map((preset) => <th scope="col" role="columnheader" key={preset.key} data-rcm-col={preset.key}>{preset.short}<span className="rcm-score">{preset.summary.matched} of {preset.summary.total}</span></th>)}
              <th scope="col" role="columnheader">Oracle</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {rows.map((row, i) => (
              <Fragment key={row.id}>
                <tr role="row" data-rcm-id={row.id}>
                  <th scope="row" role="rowheader">
                    <button type="button" className="rcm-req" aria-expanded={open.includes(i)} aria-controls={open.includes(i) ? `rcm-detail-${row.id}` : undefined} onClick={() => setOpen(open.includes(i) ? open.filter((o) => o !== i) : [...open, i])}>
                      <span className="rcm-req__id">{row.id}</span>{' '}<span>{row.label}</span>
                    </button>
                  </th>
                  {row.cells.map((cell, k) => (
                    <td role="cell" key={presets[k].key} className={`rcm-cell rcm-cell--${cell.verdict}`} data-verdict={cell.verdict}>
                      <span className="rcm-col" aria-hidden="true">{presets[k].short}</span>
                      <span className="rcm-cell__d">{cell.decision}</span><span className="rcm-v"><Verdict verdict={cell.verdict} /></span>
                    </td>
                  ))}
                  <td role="cell" className="rcm-oracle"><span className="rcm-col" aria-hidden="true">Oracle</span><span className="rcm-cell__d">{row.oracle}</span></td>
                </tr>
                {open.includes(i) ? (
                  <tr role="row" className="rcm-detail" id={`rcm-detail-${row.id}`}>
                    <td role="cell" colSpan={presets.length + 2}><Detail row={row} index={i} presets={presets} /></td>
                  </tr>
                ) : null}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="rcm-sums">
        {presets.map((preset) => {
          const { matched, total, over_grants, misses } = preset.summary
          return <li key={preset.key} data-rcm-sum={preset.key}><b>{preset.short}</b>: {matched} of {total} match · {over_grants} over-grant{over_grants === 1 ? '' : 's'} · {misses} miss{misses === 1 ? '' : 'es'} ({preset.stricter} stricter, {misses - preset.stricter} looser)</li>
        })}
      </ul>
    </div>
  )
}
