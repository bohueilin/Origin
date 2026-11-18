import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { evaluateDrawnSite, siteMapToWarehouseTask } from '../siteEval'
import { bfsOracle } from '../warehouse'
import { sampleFloorMap, sampleFloorOracle } from './sampleFloor'
import { SampleFloorSvg } from './ui/SampleFloorSchematic'

// Release 8: the /foundry schematic draws this route and prints this label, so both must be the
// oracle's own: finish, by 14 moves through 15 cells, dock to pick to drop, one cell per move,
// never on a wall, hazard or human-only cell.
describe('sampleFloorOracle', () => {
  const map = sampleFloorMap()
  const { label, route } = sampleFloorOracle()
  const key = (p: { x: number; y: number }) => `${p.x},${p.y}`

  it('runs 14 moves through 15 cells from the dock, via the pick, to the drop', () => {
    expect(route).toHaveLength(15)
    expect(route[0]).toEqual(map.start)
    expect(route.map(key)).toContain(key(map.item))
    expect(route[14]).toEqual(map.drop)
    for (let i = 1; i < route.length; i++) expect(Math.abs(route[i].x - route[i - 1].x) + Math.abs(route[i].y - route[i - 1].y)).toBe(1)
  })

  it("carries the oracle's own label and moves", () => {
    const oracle = bfsOracle(siteMapToWarehouseTask(map, 'amr'))
    expect(label).toBe(oracle.label)
    expect(label).toBe('finish')
    expect(route.length - 1).toBe(oracle.optimalPath.filter((a) => a.startsWith('move:')).length)
  })

  it("is the page's own evaluation of the floor, not a second replay of it", () => {
    const scored = evaluateDrawnSite(map, 'amr')
    expect(label).toBe(scored.verdict)
    expect(route).toEqual(scored.pathCells)
  })

  it('never enters a wall, hazard or human-only cell', () => {
    const off = new Set([...map.obstacles, ...map.hazards, ...map.humanOnly].map(key))
    expect(route.filter((p) => off.has(key(p)))).toEqual([])
  })
})

// A floor the oracle does not finish has no route (evaluateDrawnSite returns none). The drawing
// then shows the cells alone instead of failing.
describe('SampleFloorSvg', () => {
  const draw = (route: { x: number; y: number }[]) => renderToStaticMarkup(createElement(SampleFloorSvg, { route }))

  it('draws the route, its dots and the arrowhead on the sample floor', () => {
    const svg = draw(sampleFloorOracle().route)
    expect(svg.match(/<polyline/g)).toHaveLength(1)
    expect(svg.match(/<circle/g)).toHaveLength(15)
    expect(svg).toContain('14-move route</title>')
  })

  it.each([[[]], [[sampleFloorMap().start]]])('draws the cells alone when there is no route (%j)', (route) => {
    const svg = draw(route)
    expect(svg).not.toContain('<polyline')
    expect(svg).not.toContain('-move route')
    expect(svg).toContain('DOCK')
  })
})
