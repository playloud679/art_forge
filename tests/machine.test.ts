// The machine profile store behind the library panel, the G-code panel and artforge.machine(). Docs: docs/modules/ui/tool-library.md
import { beforeEach, expect, test, vi } from 'vitest'
import { DEFAULT_MACHINE } from '../src/core/tools'
import { loadMachine, machineChanged, resetMachine, saveMachine } from '../src/ui/tool-library'

beforeEach(() => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) })
})

/** What artforge.machine(m) does: merge into the stored profile. */
const machine = (m?: object) => { if (m) saveMachine({ ...loadMachine(), ...m }); return loadMachine() }

test('machine(m) merges: restoring the old fields does not remove light, machine({ light: false }) does', () => {
  const before = machine()
  machine({ light: true, rpmMax: 12000 })
  expect(machine(before)).toMatchObject({ light: true })          // the saved settings had no `light` field: it stays
  expect(machine({ light: false }).light).toBe(false)
})

test('reset goes back to the defaults and tells the panels', () => {
  let calls = 0
  machineChanged.push(() => calls++)
  machine({ light: true, rpmMax: 12000, feedMax: 1500, dwell: 5, parkZ: 40 })
  expect(calls).toBe(1)
  resetMachine()
  expect(loadMachine()).toEqual(DEFAULT_MACHINE)                  // no light, no dwell/park: their defaults (3 s, 20 mm) apply
  expect(calls).toBe(2)
})
