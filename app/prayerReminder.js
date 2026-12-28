// Prayer reminders: a few minutes before each Jamaat, a full-screen cover with the prayer's name,
// an ayah's meaning and recited audio (or the user's own trimmed clip). Jamaat times come from the
// shared jamaat database (edited in Track; changes apply from the next day). Works offline from the
// last good copy.
import { BrowserWindow, ipcMain, app, dialog, powerMonitor, screen } from 'electron'
import { join, extname } from 'path'
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs'

const PLAN_URL = 'https://track-hozaifa.vercel.app/api/jamaat?days=9'
const AYAT_URL = 'https://track-hozaifa.vercel.app/ayat.json'
const TZ_MIN = 6 * 60 // Asia/Dhaka
const NAMES = { fajr: 'Fajr', dhuhr: 'Dhuhr', jumuah: "Jumu'ah", asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha' }
const FALLBACK_AYAT = {
  audioBase: 'https://track-hozaifa.vercel.app/ayat/idris/',
  ayat: [
    { ref: '2:45', file: '002045.mp3', en: 'And seek help through patience and prayer. Indeed, it is difficult except for the humbly submissive.' },
    { ref: '20:14', file: '020014.mp3', en: 'Indeed, I am Allah. There is no deity except Me, so worship Me and establish prayer for My remembrance.' }
  ]
}

export const dhaka = (ms = Date.now()) => {
  const d = new Date(ms + TZ_MIN * 60000)
  return { date: d.toISOString().slice(0, 10), min: d.getUTCHours() * 60 + d.getUTCMinutes() }
}

/** The reminder that should be showing at [ms], or null. [fired] = Set of "date prayer" already shown. */
export function due (plan, ms, lead, enabled, fired) {
  if (!plan || !plan.days) return null
  const { date, min } = dhaka(ms)
  const day = plan.days.find(d => d.date === date)
  if (!day) return null
  for (const [p, j] of Object.entries(day.jamaat)) {
    if (enabled && enabled[p] === false) continue
    const at = j - lead
    if (min >= at && min < j && !fired.has(date + ' ' + p)) return { prayer: p, key: date + ' ' + p, jamaat: j }
  }
  return null
}

/** Next ayah in rotation. [chosen] = refs the user picked (null = all). Jumu'ah-only ayahs play on Jumu'ah only. */
export function pickAyah (list, prayer, index, chosen = null) {
  const picked = chosen && chosen.length ? list.filter(a => chosen.includes(a.ref)) : list
  const special = picked.filter(a => a.only === prayer)
  if (special.length) return special[index % special.length]
  let pool = picked.filter(a => !a.only)
  if (!pool.length) pool = list.filter(a => !a.only)
  return pool.length ? pool[index % pool.length] : null
}

export default function startPrayerReminders ({ settings, log, windowIconPath, dirname, onChange = () => {} }) {
  const dataDir = join(app.getPath('userData'), 'prayer')
  const ayahRoot = join(dataDir, 'ayat')
  const ayahDirFor = a => join(ayahRoot, (a.audioBase || '').split('/').filter(Boolean).pop() || 'default')
  const readJson = (f, fb) => { try { return JSON.parse(readFileSync(join(dataDir, f), 'utf8')) } catch (_) { return fb } }
  let plan = readJson('plan.json', null)
  let ayat = readJson('ayat.json', FALLBACK_AYAT)
  const fired = new Set()
  let wins = null; let current = null

  async function fetchJson (url) {
    const r = await fetch(url, { headers: { 'User-Agent': 'prayer-schedule/1.0' }, signal: AbortSignal.timeout(20000) })
    if (!r.ok) throw new Error('HTTP ' + r.status)
    return r.json()
  }
  async function refresh () {
    try { plan = await fetchJson(PLAN_URL); writeFileSync(join(dataDir, 'plan.json'), JSON.stringify(plan)); onChange() } catch (e) { log.warn('Prayer: jamaat times not reachable, using last copy', e.message) }
    try { const a = await fetchJson(AYAT_URL); if (a && a.ayat && a.ayat.length) { ayat = a; writeFileSync(join(dataDir, 'ayat.json'), JSON.stringify(a)) } } catch (_) {}
    setTimeout(cacheAudio, 20000) // after start-up has settled
  }
  async function cacheAudio () {
    const dir = ayahDirFor(ayat)
    try { mkdirSync(dir, { recursive: true }) } catch (_) {}
    for (const a of ayat.ayat) { // keep the audio on disk so reminders work offline
      const f = join(dir, a.file)
      if (existsSync(f)) continue
      try { const r = await fetch(ayat.audioBase + a.file, { signal: AbortSignal.timeout(30000) }); if (r.ok) writeFileSync(f, Buffer.from(await r.arrayBuffer())) } catch (_) {}
    }
  }

  function audioFor (prayer) {
    const mode = settings.get('prayerReminderAudio')
    const vol = Math.max(0, Math.min(1, Number(settings.get('prayerReminderVolume'))))
    if (mode === 'custom' && settings.get('prayerCustomAudio') && existsSync(settings.get('prayerCustomAudio'))) {
      return { src: 'file://' + settings.get('prayerCustomAudio').replace(/\\/g, '/'), volume: vol, start: Number(settings.get('prayerCustomStart')) || 0, end: Number(settings.get('prayerCustomEnd')) || 0, repeat: !!settings.get('prayerCustomRepeat') }
    }
    return null
  }

  function show (d, preview = false) {
    if (wins) return
    current = d
    const idx = settings.get('prayerAyahIndex') || 0
    const a = pickAyah(ayat.ayat, d.prayer, idx, settings.get('prayerAyahs'))
    if (!preview) settings.set('prayerAyahIndex', idx + 1)
    let audio = audioFor(d.prayer)
    if (!audio && settings.get('prayerReminderAudio') !== 'none' && a) {
      const f = join(ayahDirFor(ayat), a.file)
      audio = { src: existsSync(f) ? 'file://' + f.replace(/\\/g, '/') : ayat.audioBase + a.file, volume: Math.max(0, Math.min(1, Number(settings.get('prayerReminderVolume')))), start: 0, end: 0, repeat: false }
    }
    const level = settings.get('prayerReminderLevel') // 'after' | 'locked' | 'free'
    const secs = Math.max(1, Number(settings.get('prayerReminderSeconds')) || 1)
    const data = { name: NAMES[d.prayer] || d.prayer, prayer: d.prayer, ayah: a ? a.en : '', ref: a ? a.ref : '', audio, level, secs, hold: !!settings.get('prayerReminderHold'), preview, startedAt: Date.now() }
    let canClose = false
    wins = []
    const displays = screen.getAllDisplays()
    for (let i = 0; i < displays.length; i++) {
      const b = displays[i].bounds
      const w = new BrowserWindow({
        x: b.x,
        y: b.y,
        width: b.width,
        height: b.height,
        frame: false,
        resizable: false,
        movable: false,
        minimizable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        fullscreen: process.platform !== 'darwin',
        show: false,
        backgroundColor: '#0b1320',
        icon: windowIconPath(),
        title: 'ScreenRest',
        webPreferences: { preload: join(dirname, 'prayer-preload.mjs'), sandbox: false }
      })
      w.setAlwaysOnTop(true, 'screen-saver')
      w.setVisibleOnAllWorkspaces(true)
      w.on('close', e => { if (!canClose) e.preventDefault() })
      w.once('ready-to-show', () => { w.show(); if (i === 0) w.focus() })
      w.loadURL('file://' + join(dirname, 'prayer.html') + '?main=' + (i === 0 ? 1 : 0))
      wins.push(w)
    }
    const done = () => {
      if (!wins) return
      canClose = true
      const ws = wins; wins = null; current = null
      ws.forEach(w => { try { if (!w.isDestroyed()) w.close() } catch (_) {} })
    }
    ipcMain.removeHandler('prayer-data')
    ipcMain.handle('prayer-data', () => data)
    ipcMain.removeAllListeners('prayer-dismiss')
    ipcMain.on('prayer-dismiss', () => {
      const passed = (Date.now() - data.startedAt) / 1000
      if (data.preview || level === 'free' || (level === 'after' && passed >= secs - 0.5)) done()
    })
    if (level === 'locked') setTimeout(done, secs * 1000)
    if (preview && level === 'locked') setTimeout(done, Math.min(secs, 15) * 1000)
  }

  function tick () {
    if (!settings.get('prayerReminderEnabled') || wins) return
    const d = due(plan, Date.now(), Number(settings.get('prayerReminderLead')) || 4, settings.get('prayerReminderPrayers'), fired)
    if (!d) return
    fired.add(d.key)
    log.info('Prayer: reminder for ' + d.prayer)
    show(d)
  }

  ipcMain.handle('prayer-pick-audio', async () => {
    const r = await dialog.showOpenDialog({ title: 'Choose a sound', properties: ['openFile'], filters: [{ name: 'Audio', extensions: ['mp3', 'm4a', 'wav', 'ogg', 'aac', 'flac', 'opus'] }] })
    if (r.canceled || !r.filePaths[0]) return null
    const dest = join(dataDir, 'custom' + extname(r.filePaths[0]).toLowerCase())
    try { copyFileSync(r.filePaths[0], dest) } catch (e) { log.error(e); return null }
    settings.set('prayerCustomAudio', dest)
    settings.set('prayerReminderAudio', 'custom')
    return dest
  })
  ipcMain.handle('prayer-ayat', () => {
    const dir = ayahDirFor(ayat)
    return { ...ayat, ayat: ayat.ayat.map(a => ({ ...a, src: existsSync(join(dir, a.file)) ? 'file://' + join(dir, a.file).replace(/\\/g, '/') : ayat.audioBase + a.file })) }
  })
  ipcMain.handle('prayer-preview', () => { show({ prayer: 'asr', key: 'preview' }, true); return true })
  ipcMain.handle('prayer-today', () => {
    const { date } = dhaka(); const day = plan && plan.days && plan.days.find(d => d.date === date)
    return day ? { jamaat: day.jamaat, friday: day.friday } : null
  })

  refresh().then(tick)
  setInterval(refresh, 60 * 60 * 1000)
  setInterval(tick, 15 * 1000)
  powerMonitor.on('resume', () => { refresh().then(tick) })
  powerMonitor.on('unlock-screen', tick)
  const next = () => {
    if (!plan || !plan.days) return null
    const { date, min } = dhaka()
    for (const d of plan.days) {
      if (d.date < date) continue
      const list = Object.entries(d.jamaat).filter(([p, j]) => d.date > date || j > min).sort((a, b) => a[1] - b[1])
      if (list.length) return { prayer: list[0][0], name: NAMES[list[0][0]], jamaat: list[0][1], date: d.date }
    }
    return null
  }
  return { refresh, tick, next, preview: () => show({ prayer: 'asr', key: 'preview' }, true), isShowing: () => !!current }
}
