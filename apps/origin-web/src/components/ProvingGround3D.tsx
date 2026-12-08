// 3D proving ground — renders the SAME deterministic multi-robot plan the 2D
// MultiRobotSim uses (planMultiAgent), in a realistic Three.js warehouse. Robots
// are modelled to match the chosen embodiment (humanoid, dog, drone, arm, carrier,
// AMR), drive to their item, lift a box, carry it to the drop, stack it, and return
// home. High-bay racking gives real warehouse height; boxes stack only on the drop.
// Nothing here re-plans or re-scores — it's faithful 3D playback of the oracle plan.
// This file draws the view's frame, controls, readout and legend with the page. The scene
// (three.js) is ProvingGround3DScene.ts, loaded when the canvas comes within one viewport of
// the visible area (Release 8, M18.2), so nothing around the canvas moves when it arrives.

import { useEffect, useMemo, useRef, useState } from 'react'
import { usePlaybackVisibility } from '../shared/usePlaybackVisibility'
import type { DescriptiveSiteMap } from '../workflowDraft'
import { siteFleets } from '../workflowDraft'
import { planMultiAgent, type MultiAgentPlan } from '../multiAgent'
import type { GridPos } from '../warehouse'
import type { RobotEmbodiment, PhysicalDomain } from '../environmentPlan'
// One colour per fleet, shared with the editor and the 2D playback.
import { FLEET_COLORS } from '../shared/fleetPalette'
import { lastTick, robotCode, tickState, type DrawnAs } from '../proving-ground/tickState'
import { TickReadout } from './TickReadout'
import './floorPlayback.css'

const CYCLE: RobotEmbodiment[] = ['amr', 'humanoid', 'dog', 'arm', 'drone', 'carrier', 'forklift', 'tugger', 'scrubber', 'delivery']

const DOMAIN_STRUCT_LABEL: Record<PhysicalDomain, string> = {
  warehouse: 'high-bay rack', logistics: 'high-bay rack', manufacturing: 'machine cell',
  hospital: 'supply cabinet', lab: 'lab bench + hood', eldercare: 'storage unit',
}

export function ProvingGround3D({ siteMap, embodiment, domain = 'warehouse', initialTick, onTick }: {
  siteMap: DescriptiveSiteMap; verdict?: string; embodiment?: RobotEmbodiment; domain?: PhysicalDomain
  /** The tick to open on, carried from the other view; left out, tick 0. */
  initialTick?: number
  /** Told each tick the visitor moves the playback to, so the other view can open on it. */
  onTick?: (tick: number) => void
}) {
  const mountRef = useRef<HTMLDivElement | null>(null)
  const visible = usePlaybackVisibility(mountRef)
  const visibleRef = useRef(false)
  const wakeRef = useRef<() => void>(() => {})
  const replayRef = useRef<() => void>(() => {})
  const stepRef = useRef<() => void>(() => {})
  const settleRef = useRef<() => void>(() => {})
  const resetViewRef = useRef<() => void>(() => {})
  // Opens paused on its first frame; motion starts only from the visitor's Play.
  const playingRef = useRef(false)
  const speedRef = useRef(1)
  const progFillRef = useRef<HTMLDivElement | null>(null)
  const progTxtRef = useRef<HTMLSpanElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const webglOK = useMemo(() => {
    try {
      const c = document.createElement('canvas')
      return !!(window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl')))
    } catch { return false }
  }, [])
  const [sceneCode, setSceneCode] = useState<typeof import('./ProvingGround3DScene') | null>(null)
  const [sceneFailed, setSceneFailed] = useState(false)
  useEffect(() => {
    const mount = mountRef.current
    if (!mount || !webglOK || sceneCode || sceneFailed) return
    let live = true
    const load = () => import('./ProvingGround3DScene').then((m) => { if (live) setSceneCode(m) }, () => { if (live) setSceneFailed(true) })
    if (!('IntersectionObserver' in window)) { void load(); return () => { live = false } }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); void load() }
    }, { rootMargin: '100% 0px' })
    io.observe(mount)
    return () => { live = false; io.disconnect() }
  }, [webglOK, sceneCode, sceneFailed])
  const emb: RobotEmbodiment = embodiment ?? 'amr'

  const { fleets, plan, robotFleet, fleetEmbs, invented } = useMemo(() => {
    const fleets = siteFleets(siteMap)
    const fEmbs = fleets.map((f) => f.embodiment)
    let robots: GridPos[] = fleets.flatMap((f) => f.robots)
    let items: GridPos[] = fleets.flatMap((f) => f.items)
    let drops: GridPos[] = fleets.flatMap((f) => f.drops)
    let rFleet = fleets.flatMap((f, fi) => f.robots.map(() => fi))
    let iFleet = fleets.flatMap((f, fi) => f.items.map(() => fi))
    let dFleet = fleets.flatMap((f, fi) => f.drops.map(() => fi))
    if (robots.length === 0) {
      robots = [siteMap.start]; items = [siteMap.item]; drops = [siteMap.drop]
      rFleet = [0]; iFleet = [0]; dFleet = [0]
    }
    const p = planMultiAgent({
      width: siteMap.width, height: siteMap.height,
      blocked: siteMap.obstacles, unsafe: [...siteMap.hazards, ...siteMap.humanOnly],
      robots, items, drops, robotFleet: rFleet, itemFleet: iFleet, dropFleet: dFleet,
    })
    return { fleets, plan: p as MultiAgentPlan, robotFleet: rFleet, fleetEmbs: fEmbs, invented: fleets.every((f) => f.robots.length === 0) }
  }, [siteMap])
  // Each robot's type as this view draws it: explicit per robot, else its fleet's, else the
  // workflow's ('other' cycles types per robot for a visibly mixed fleet).
  const botEmbs = useMemo(() => plan.robots.map((r) => {
    const home = r.start ?? { x: 0, y: 0 }
    return siteMap.robotTypes?.[`${home.x},${home.y}`] ?? fleetEmbs[robotFleet[r.index] ?? r.fleet ?? 0] ?? (emb === 'other' ? CYCLE[r.index % CYCLE.length] : emb)
  }), [plan, siteMap, fleetEmbs, robotFleet, emb])

  // The whole tick the last frame drew. The readout prints this tick, so it describes the picture.
  const last = lastTick(plan)
  const [tick, setTick] = useState(() => Math.min(initialTick ?? 0, last))
  const tickRef = useRef(tick)
  // Tell the page each tick this view comes to show, unless it is the tick the page already has
  // (the one it opened this view on) or, with none carried, tick 0.
  const known = useRef(initialTick)
  useEffect(() => {
    tickRef.current = tick
    if (tick === (known.current ?? 0)) return
    known.current = tick
    onTick?.(tick)
  }, [tick, onTick])
  const [complete, setComplete] = useState(() => last > 0 && tick >= last)

  const [playbackScene, setPlaybackScene] = useState({ plan, emb, domain })
  if (playbackScene.plan !== plan || playbackScene.emb !== emb || playbackScene.domain !== domain) {
    // A changed floor, domain or robot type opens paused on its first frame.
    setPlaybackScene({ plan, emb, domain })
    setPlaying(false)
    setComplete(false)
    setTick(0)
  }

  useEffect(() => {
    const mount = mountRef.current
    if (!mount || !webglOK || !sceneCode) return
    return sceneCode.mountScene({
      mount, siteMap, fleets, plan, robotFleet, botEmbs, domain,
      wakeRef, replayRef, stepRef, settleRef, resetViewRef, visibleRef, playingRef, speedRef, tickRef, progFillRef, progTxtRef,
      setPlaying, setComplete, setTick,
    })
  }, [siteMap, fleets, plan, robotFleet, botEmbs, domain, webglOK, sceneCode])

  useEffect(() => {
    visibleRef.current = visible
    playingRef.current = playing
    wakeRef.current()
  }, [visible, playing, plan, emb, domain])

  const togglePlay = () => {
    const next = complete || !playing
    playingRef.current = next
    setPlaying(next)
    if (complete) { setComplete(false); replayRef.current() }
    else if (!next) settleRef.current()
    else wakeRef.current()
  }
  const pause = () => { playingRef.current = false; setPlaying(false) }
  const stepOnce = () => { if (tick < last) { pause(); stepRef.current() } }
  const rewind = () => { if (tick > 0 || playing) { pause(); setComplete(false); replayRef.current() } }
  const bumpSpeed = () => { const v = speed >= 2 ? 1 : speed + 0.5; setSpeed(v); speedRef.current = v }

  // The readout's rows. Two robots this view draws off the plan or the editor, said in a note
  // under the rows: an arm stays bolted to its start cell, and on a floor with no robot placed
  // the view draws one at the floor's start cell (the 2D view draws none). That one has no
  // editor code, since the editor placed no robot and numbers robots from 1.
  const codes = plan.robots.map((r, i) => (invented ? '' : robotCode(siteMap, r.start, botEmbs[i])))
  const drawnAs = plan.robots.map((r, i): DrawnAs | undefined => botEmbs[i] === 'arm'
    ? { cell: r.start, note: 'fixed arm, drawn at its start cell' }
    : invented ? { note: 'no robot placed: 3D draws one at the start cell and plans one item for it' } : undefined)

  if (!webglOK) return <div className="pg3d-fallback">This browser can’t open a 3D (WebGL) view — use the 2D toggle.</div>

  return (
    <div className="pg3d">
      <div className="pg3d-canvas" ref={mountRef}>
        {sceneFailed && <div className="pg3d-fallback">The 3D view did not load. Reload the page, or use the 2D toggle.</div>}
      </div>
      {/* Transport sits directly above the progress bar; Play is the clear primary. */}
      <div className="pg3d-controls">
        {/* data-longest holds a button at its widest label; aria-disabled keeps focus on a button with nothing to do. */}
        <button className="pg3d-btn primary" data-longest="Replay" onClick={togglePlay}>{complete ? 'Replay' : playing ? 'Pause' : 'Play'}</button>
        <button className="pg3d-btn" aria-disabled={tick >= last || undefined} onClick={stepOnce}>Step</button>
        <button className="pg3d-btn" aria-disabled={(tick === 0 && !playing) || undefined} onClick={rewind}>Back to tick 0</button>
        <button className="pg3d-btn" data-longest="1.5× speed" onClick={bumpSpeed} aria-label="Change playback speed">{`${speed}× speed`}</button>
        <button className="pg3d-btn" onClick={() => resetViewRef.current()}>Reset view</button>
      </div>
      <div className="pg3d-progress">
        <div className="pg3d-prog-track"><div className="pg3d-prog-fill" ref={progFillRef} /></div>
        <span className="pg3d-prog-txt"><span ref={progTxtRef}>starting…</span></span>
      </div>
      <TickReadout state={tickState(plan, tick, codes, drawnAs)} live={!playing} />
      <div className="pg3d-legend">
        {fleetEmbs.map((_, fi) => (
          <span key={fi}><i style={{ background: FLEET_COLORS[fi % FLEET_COLORS.length] }} /> Fleet {fi + 1}</span>
        ))}
        <span><i className="lg-box" /> cargo</span>
        <span><i className="lg-rack" /> {DOMAIN_STRUCT_LABEL[domain] ?? 'structure'}</span>
        <span><i className="lg-haz" /> hazard</span>
        <span><i className="lg-hum" /> human-only</span>
        <span className="pg3d-note">Same deterministic plan as 2D — robots pick up, carry, stack on the drop, and return home.</span>
      </div>
    </div>
  )
}
