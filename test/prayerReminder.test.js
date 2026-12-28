import { describe, it, expect, vi } from 'vitest'
vi.mock('electron', () => ({ BrowserWindow: class {}, ipcMain: {}, app: {}, dialog: {}, powerMonitor: {}, screen: {} }))
const { due, pickAyah, dhaka } = await import('../app/prayerReminder.js')

// 2026-12-16 16:11 in Dhaka = 10:11 UTC
const at = (h, m) => Date.UTC(2026, 11, 16, h - 6, m)
const plan = { days: [{ date: '2026-12-16', jamaat: { fajr: 365, dhuhr: 795, asr: 975, maghrib: 1044, isha: 1175 } }] }

describe('prayer reminder timing', () => {
  it('reads Dhaka time', () => {
    expect(dhaka(at(16, 11))).toEqual({ date: '2026-12-16', min: 16 * 60 + 11 })
  })
  it('fires from lead minutes before Jamaat until Jamaat', () => {
    expect(due(plan, at(16, 10), 4, null, new Set())).toBeNull()
    expect(due(plan, at(16, 11), 4, null, new Set()).prayer).toBe('asr')
    expect(due(plan, at(16, 14), 4, null, new Set()).prayer).toBe('asr')
    expect(due(plan, at(16, 15), 4, null, new Set())).toBeNull()
  })
  it('fires once per prayer per day', () => {
    expect(due(plan, at(16, 12), 4, null, new Set(['2026-12-16 asr']))).toBeNull()
  })
  it('skips prayers that are switched off', () => {
    expect(due(plan, at(16, 12), 4, { asr: false }, new Set())).toBeNull()
  })
  it('no plan or other day: nothing', () => {
    expect(due(null, at(16, 12), 4, null, new Set())).toBeNull()
    expect(due(plan, Date.UTC(2026, 11, 17, 10, 12), 4, null, new Set())).toBeNull()
  })
})

describe('ayah rotation', () => {
  const list = [{ ref: 'a' }, { ref: 'b' }, { ref: 'j', only: 'jumuah' }]
  it('rotates through general ayahs, never the Jumuah one', () => {
    expect([0, 1, 2, 3].map(i => pickAyah(list, 'asr', i).ref)).toEqual(['a', 'b', 'a', 'b'])
  })
  it("uses the Jumu'ah ayah for Jumu'ah", () => {
    expect(pickAyah(list, 'jumuah', 5).ref).toBe('j')
  })
})

describe('picked ayahs only', () => {
  const list = [{ ref: 'a' }, { ref: 'b' }, { ref: 'c' }, { ref: 'j', only: 'jumuah' }]
  it('rotates only through what was picked', () => {
    expect([0, 1, 2].map(i => pickAyah(list, 'asr', i, ['a', 'c']).ref)).toEqual(['a', 'c', 'a'])
  })
  it('null pick = all', () => {
    expect(pickAyah(list, 'asr', 1, null).ref).toBe('b')
  })
  it("Jumu'ah ayah only when picked", () => {
    expect(pickAyah(list, 'jumuah', 0, ['a']).ref).toBe('a')
    expect(pickAyah(list, 'jumuah', 0, ['a', 'j']).ref).toBe('j')
  })
  it('falls back to all when the pick has nothing usable', () => {
    expect(pickAyah(list, 'asr', 0, ['j']).ref).toBe('a')
  })
})
