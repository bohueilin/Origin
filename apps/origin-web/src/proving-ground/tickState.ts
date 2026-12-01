// The state the proving-ground playback holds at one tick (release 8, M3), read from the
// planner's plan and nothing else: each robot's cell and whether it is carrying, how many items
// have been picked, and the planner's own plan-wide check. The 2D and 3D views draw from the
// same fields; the readout under each prints this, so a tick can be read and copied as text.
//
// What the playback does not have at tick level, so this does not show: a reward (the oracle
// scores one episode per robot type, not per tick) and a collision count (the planner states
// one fact for the whole plan, fullyDeconflicted).
import { EMBODIMENT_CODE, type RobotEmbodiment } from '../environmentPlan'
import type { MultiAgentPlan } from '../multiAgent'
import type { GridPos } from '../warehouse'
import { robotNumber, type DescriptiveSiteMap } from '../workflowDraft'

export interface TickRobot {
  /** Fleet index, 0-based, as the plan gives it. */
  fleet: number
  /** The editor's code for the robot (AM1, HU1…); empty for a robot the editor did not place. */
  code: string
  cell: GridPos
  carrying: boolean
  /** Where this view's robot departs from the plan or the editor, when it does. The same at every tick. */
  note?: string
}

export interface TickState {
  tick: number
  lastTick: number
  robots: TickRobot[]
  itemsPicked: number
  items: number
  /** The planner's check of the whole plan: no two robots share a cell or swap cells at any step. */
  fullyDeconflicted: boolean
}

/** A view's own departure from the plan for one robot: 3D bolts an arm to its start cell. */
export interface DrawnAs { cell?: GridPos; note?: string }

export const lastTick = (plan: MultiAgentPlan) => Math.max(plan.ticks - 1, 0)

/** A cell in the playback axes' own form: column letter, row number (B4). */
export const cellName = (p: GridPos) => `${String.fromCharCode(65 + p.x)}${p.y + 1}`

/** The editor's code for a robot: its type's two letters and its number within its fleet. */
export const robotCode = (map: DescriptiveSiteMap, home: GridPos, emb: RobotEmbodiment) => `${EMBODIMENT_CODE[emb]}${robotNumber(map, home.x, home.y)}`

export function tickState(plan: MultiAgentPlan, tick: number, codes: readonly string[], drawnAs: readonly (DrawnAs | undefined)[] = []): TickState {
  const last = lastTick(plan)
  const t = Math.max(0, Math.min(Math.floor(tick), last))
  return {
    tick: t,
    lastTick: last,
    robots: plan.robots.map((r, i) => ({
      fleet: r.fleet,
      code: codes[i] ?? '',
      cell: drawnAs[i]?.cell ?? r.timeline[Math.min(t, r.timeline.length - 1)] ?? r.start,
      carrying: r.carryingAt[Math.min(t, r.carryingAt.length - 1)] ?? false,
      ...(drawnAs[i]?.note ? { note: drawnAs[i]?.note } : {}),
    })),
    itemsPicked: plan.itemPickTick.filter((pick) => t >= pick).length,
    items: plan.itemPickTick.length,
    fullyDeconflicted: plan.fullyDeconflicted,
  }
}
