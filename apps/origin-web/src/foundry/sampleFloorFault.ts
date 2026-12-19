// The /foundry single-cell check (release 8, M3): what the oracle and the margin report return
// for the sample floor with at most one free cell turned into a wall.
//
// It computes nothing of its own. The verdict and the route are evaluateDrawnSite's, the
// evaluation every drawn floor gets; the single-cell sweep and the disconnection margin are
// analyzeFloorMargin's. The page calls this once on load for the unblocked floor, and again
// each time the visitor presses a button, and shows what comes back; no blocked floor's result
// is stored ahead of its press.
import { analyzeFloorMargin, type FloorMarginReport } from '../floorMargin'
import { evaluateDrawnSite } from '../siteEval'
import type { GridPos, WarehouseTerminal } from '../warehouse'
import type { DescriptiveSiteMap } from '../workflowDraft'

export type CellKind = 'free' | 'dock' | 'pick' | 'drop' | 'wall' | 'hazard' | 'human-only'

/** Whether two cells are one cell; no cell (nothing selected, nothing blocked) is never one. */
export const same = (a: GridPos | null | undefined, b: GridPos | null | undefined) => !!a && !!b && a.x === b.x && a.y === b.y

/** A cell as the page names it, 1-based: "column 6, row 9". */
export const where = (p: GridPos) => `column ${p.x + 1}, row ${p.y + 1}`

// Why a cell can or cannot be blocked. The check blocks free cells only, as the margin report's
// own sweep does: the dock, the pick and the drop are the route's fixed points, and a wall, a
// hazard or a human-only cell is already closed to the robot.
const WHY: Record<CellKind, string> = {
  free: 'a free cell. It can be blocked.',
  dock: 'the dock. The route starts here, so the check does not block it.',
  pick: 'the pick cell. The route must reach it, so the check does not block it.',
  drop: 'the drop. The route ends here, so the check does not block it.',
  wall: 'a wall. It is already blocked.',
  hazard: 'a hazard. The robot may not enter it already, so there is nothing to block.',
  'human-only': 'a human-only cell. The robot may not enter it already, so there is nothing to block.',
}
export const CELL_KINDS = Object.keys(WHY) as CellKind[]
/** The sentence for one cell: where it is, and why it can or cannot be blocked. The page's
 *  selected-cell line shows it, and each cell of the grid carries it as its name. */
export const cellLine = (p: GridPos, kind: CellKind, isBlocked: boolean) => `Column ${p.x + 1}, row ${p.y + 1}: ${isBlocked ? 'blocked as the candidate fault. Clear it to restore the floor.' : WHY[kind]}`

export function cellKind(map: DescriptiveSiteMap, p: GridPos): CellKind {
  if (same(p, map.start)) return 'dock'
  if (same(p, map.item)) return 'pick'
  if (same(p, map.drop)) return 'drop'
  if (map.obstacles.some((c) => same(c, p))) return 'wall'
  if (map.hazards.some((c) => same(c, p))) return 'hazard'
  if (map.humanOnly.some((c) => same(c, p))) return 'human-only'
  return 'free'
}

export interface FloorCheck {
  blocked: GridPos | null
  verdict: WarehouseTerminal
  /** The oracle's route, dock to drop; empty unless the verdict is finish. */
  route: GridPos[]
  moves: number
  /** Whether the route differs from the route with no cell blocked. */
  routeChanged: boolean
  margin: FloorMarginReport
}

export function checkFloor(map: DescriptiveSiteMap, blocked: GridPos | null): FloorCheck {
  const inside = blocked && blocked.x >= 0 && blocked.y >= 0 && blocked.x < map.width && blocked.y < map.height
  if (blocked && (!inside || cellKind(map, blocked) !== 'free')) throw new Error('Only a free cell on the floor can be blocked.')
  const floor = blocked ? { ...map, obstacles: [...map.obstacles, { ...blocked }] } : map
  const { verdict, pathCells: route } = evaluateDrawnSite(floor, 'amr')
  const open = blocked ? evaluateDrawnSite(map, 'amr').pathCells : route
  return {
    blocked: blocked ? { ...blocked } : null,
    verdict,
    route,
    moves: Math.max(0, route.length - 1),
    routeChanged: route.length !== open.length || route.some((p, i) => !same(p, open[i])),
    margin: analyzeFloorMargin(floor),
  }
}
