import { describe, expect, it } from 'vitest'
import { planMultiAgent } from '../multiAgent'
import { siteFleets } from '../workflowDraft'
import { starterUnderstanding } from './starterFloor'
import { cellName, lastTick, robotCode, tickState } from './tickState'

// Release 8, M3: the tick readout prints tickState(). It adds nothing to the plan: at every
// tick of the starter floor each robot's cell and carrying flag are the plan's own timeline and
// carryingAt entries, and the picked count is the plan's itemPickTick compared with the tick.
const map = starterUnderstanding().siteMap
const fleets = siteFleets(map)
const robots = fleets.flatMap((f) => f.robots), items = fleets.flatMap((f) => f.items), drops = fleets.flatMap((f) => f.drops)
const plan = planMultiAgent({
  width: map.width, height: map.height, blocked: map.obstacles, unsafe: [...map.hazards, ...map.humanOnly], robots, items, drops,
  robotFleet: fleets.flatMap((f, fi) => f.robots.map(() => fi)), itemFleet: fleets.flatMap((f, fi) => f.items.map(() => fi)), dropFleet: fleets.flatMap((f, fi) => f.drops.map(() => fi)),
})
const codes = plan.robots.map((r) => robotCode(map, r.start, fleets[r.fleet].embodiment ?? 'amr'))

describe('tickState on the starter floor', () => {
  it('names the four starter robots as the editor does', () => {
    expect(plan.robots).toHaveLength(4)
    expect(codes).toEqual(['AM1', 'AM2', 'HU1', 'DG1'])
    expect(plan.robots.map((r) => r.fleet)).toEqual([0, 0, 1, 2])
  })

  it('at every tick gives the plan\'s own cell and carrying flag for each robot, and its picked count', () => {
    const last = lastTick(plan)
    expect(last).toBe(plan.ticks - 1)
    expect(last).toBeGreaterThan(5)
    let moved = 0, carried = 0
    for (let t = 0; t <= last; t++) {
      const s = tickState(plan, t, codes)
      expect([s.tick, s.lastTick, s.items, s.fullyDeconflicted]).toEqual([t, last, plan.itemPickTick.length, plan.fullyDeconflicted])
      s.robots.forEach((r, i) => {
        expect(r.cell, `tick ${t}, robot ${i}`).toEqual(plan.robots[i].timeline[t])
        expect(r.carrying, `tick ${t}, robot ${i}`).toBe(plan.robots[i].carryingAt[t])
        expect([r.fleet, r.code]).toEqual([plan.robots[i].fleet, codes[i]])
        if (t > 0 && cellName(r.cell) !== cellName(plan.robots[i].timeline[t - 1])) moved += 1
        if (r.carrying) carried += 1
      })
      expect(s.itemsPicked, `tick ${t}`).toBe(plan.itemPickTick.filter((pick) => pick <= t).length)
    }
    expect(moved).toBeGreaterThan(0)
    expect(carried).toBeGreaterThan(0)
    // The count runs from none to all of the floor's items.
    expect(tickState(plan, 0, codes).itemsPicked).toBe(0)
    expect(tickState(plan, last, codes).itemsPicked).toBe(items.length)
  })

  it('holds a tick inside the plan and takes a whole tick from a fractional one', () => {
    const last = lastTick(plan)
    expect(tickState(plan, -3, codes).tick).toBe(0)
    expect(tickState(plan, last + 40, codes).tick).toBe(last)
    expect(tickState(plan, 2.9, codes)).toEqual(tickState(plan, 2, codes))
  })

  it('shows the cell a view says it draws in place of the plan\'s, with the view\'s reason', () => {
    const s = tickState(plan, 5, codes, [undefined, { cell: plan.robots[1].start, note: 'fixed arm' }])
    expect(s.robots[0]).toEqual(tickState(plan, 5, codes).robots[0])
    expect(s.robots[1]).toMatchObject({ cell: plan.robots[1].start, note: 'fixed arm', carrying: plan.robots[1].carryingAt[5] })
  })

  it('writes a cell as the playback axes do', () => {
    expect([cellName({ x: 0, y: 0 }), cellName({ x: 1, y: 3 }), cellName({ x: 11, y: 8 })]).toEqual(['A1', 'B4', 'L9'])
  })
})
