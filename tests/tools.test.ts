import { describe, expect, it } from 'vitest'
import { cutData, LIBRARY, MATERIALS, materialById, type Machine } from '../src/core/tools'

const m = (id: string) => materialById(id)
const tool = (name: string) => LIBRARY.find(t => t.name === name)!
const open: Machine = { rpmMin: 1000, rpmMax: 30000, feedMax: 100000 }

describe('tool library', () => {
  it('has every shape with several sizes, unique names', () => {
    for (const s of ['flat', 'ball', 'vbit', 'drill']) expect(LIBRARY.filter(t => t.shape === s).length).toBeGreaterThan(5)
    expect(new Set(LIBRARY.map(t => t.name)).size).toBe(LIBRARY.length)
    expect(tool('A V 90° Ø12')).toMatchObject({ shape: 'vbit', angle: 90, diameter: 12 })
  })
  it('unknown material ids fall back to the first one', () => { expect(materialById('nope')).toBe(MATERIALS[0]) })
})

describe('cutData', () => {
  it('spindle from the cutting speed, feed = rpm × flutes × chip load (Ø6, 2 flutes, MDF)', () => {
    const c = cutData(tool('Piana Ø6 2T'), m('mdf'), open)
    expect(c.spindle).toBe(21200)                        // 400·1000 / (π·6) = 21221
    expect(c.feed).toBe(11880)                           // 21221 · 2 · 0.28
    expect(c.plunge).toBe(3570); expect(c.pass).toBe(6); expect(c.stepover).toBe(0.4)
  })
  it('stays within the machine: spindle range and maximum feed', () => {
    const c = cutData(tool('Piana Ø6 2T'), m('mdf'))   // default machine: 8000–24000 rpm, 6000 mm/min
    expect(c.feed).toBe(6000); expect(c.plunge).toBe(1800)
    const tiny = cutData(tool('Piana Ø1 2T'), m('mdf'))
    expect(tiny.spindle).toBe(24000)
    expect(tiny.feed).toBe(3210)                         // 24000 · 2 · 0.28 · (1/6)^0.8 = 3206
  })
  it('aluminium: slow, small chips, shallow passes', () => {
    const c = cutData(tool('Piana Ø6 1T'), m('alu'), open)
    expect(c.spindle).toBe(10600); expect(c.feed).toBe(530); expect(c.pass).toBe(1.2)
  })
  it('drills: half the cutting speed, feed per revolution, plunge = feed, pecks one diameter deep', () => {
    const c = cutData(tool('Punta Ø5 2T'), m('softwood'), open)
    expect(c.spindle).toBe(12700); expect(c.feed).toBe(1590); expect(c.plunge).toBe(1590); expect(c.pass).toBe(5)
  })
  it('V bits and ball noses', () => {
    expect(cutData(tool('A V 90° Ø12'), m('mdf'), open).spindle).toBe(21200)   // like a Ø6: half the diameter
    expect(cutData(tool('Sferica Ø6 2T'), m('mdf'), open).stepover).toBe(0.15)
  })
})
