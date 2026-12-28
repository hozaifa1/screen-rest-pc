// Settings window: four tabs (Breaks, Prayer, Sound, More). Every control updates the screen at once
// and saves in the background.
const $ = id => document.getElementById(id)
const $$ = sel => [...document.querySelectorAll(sel)]

const MIN = 60000
const LADDERS = {
  microbreakInterval: [5, 10, 15, 20, 25, 30, 40, 45, 60, 90, 120].map(m => m * MIN),
  microbreakDuration: [10, 15, 20, 30, 45, 60, 90, 120, 180, 300].map(s => s * 1000),
  prayerReminderLead: [1, 2, 3, 4, 5, 6, 8, 10, 12, 15],
  prayerReminderSeconds: [1, 3, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 300]
}
const PRAYERS = [['fajr', 'Fajr'], ['dhuhr', 'Dhuhr'], ['asr', 'Asr'], ['maghrib', 'Maghrib'], ['isha', 'Isha']]

let s = {}
let today = null
let sheetKey = null
let editing = -1

const save = (k, v) => { s[k] = v; render(); window.settings.saveSettings(k, v) }
const t12 = m => { const h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` }
const secs = n => n < 60 ? [n, 's'] : (n % 60 ? [Math.round(n / 6) / 10, 'min'] : [n / 60, 'min'])
const fmt = (key, v) => {
  if (key === 'microbreakInterval') return v >= 60 * MIN && v % (60 * MIN) === 0 ? [v / (60 * MIN), 'h'] : [v / MIN, 'min']
  if (key === 'microbreakDuration') return secs(v / 1000)
  if (key === 'prayerReminderLead') return [v, 'min']
  if (key === 'prayerReminderSeconds') return secs(v)
  if (key === 'prayerCustomEnd' && !v) return ['end', '']
  return [v, 's']
}
const setVal = (el, key) => {
  const [n, u] = fmt(key, s[key])
  el.textContent = n
  if (u) { const i = document.createElement('i'); i.textContent = u; el.appendChild(i) }
}
function stepLadder (key, dir) {
  const L = LADDERS[key]; const v = Number(s[key]) || 0
  if (!L) { // plain seconds (sound trim)
    let n = Math.max(0, Math.min(600, v + dir))
    if (key === 'prayerCustomEnd' && n && n <= s.prayerCustomStart) n = dir > 0 ? s.prayerCustomStart + 1 : 0
    if (key === 'prayerCustomStart' && s.prayerCustomEnd && n >= s.prayerCustomEnd) return
    return save(key, n)
  }
  let i = L.findIndex(x => x >= v); if (i < 0) i = L.length - 1
  if (L[i] !== v) { if (dir < 0) i = Math.max(0, i - 1) } else i = Math.max(0, Math.min(L.length - 1, i + dir))
  if (L[i] !== v) save(key, L[i])
}

function nextPrayer () {
  if (!today) return null
  const d = new Date(Date.now() + 6 * 3600000); const now = d.getUTCHours() * 60 + d.getUTCMinutes()
  const list = Object.entries(today.jamaat).filter(([, j]) => j > now).sort((a, b) => a[1] - b[1])
  return list.length ? list[0][0] : null
}

function renderDay () {
  const on = s.prayerReminderPrayers || {}
  const next = nextPrayer()
  const box = $('day'); box.textContent = ''
  for (const [k0, name0] of PRAYERS) {
    const k = k0 === 'dhuhr' && today && today.friday ? 'jumuah' : k0
    const name = k === 'jumuah' ? 'Jumu’ah' : name0
    const b = document.createElement('button')
    b.className = 'pr' + (on[k] === false ? ' off' : '') + (k === next ? ' next' : '')
    b.setAttribute('aria-pressed', on[k] !== false)
    b.dataset.p = k
    b.innerHTML = '<svg viewBox="0 0 24 30" aria-hidden="true"><path d="M4 29V13c0-5 3.6-8.5 8-10.5 4.4 2 8 5.5 8 10.5v16"/><circle cx="12" cy="14" r="1.6"/></svg>'
    const n = document.createElement('span'); n.textContent = name
    const t = document.createElement('b'); t.textContent = today && today.jamaat[k] != null ? t12(today.jamaat[k]) : '–'
    b.append(n, t)
    box.appendChild(b)
  }
}

function render () {
  $$('.dial').forEach(d => {
    const key = d.dataset.key; const L = LADDERS[key]
    setVal(d.querySelector('.v'), key)
    const f = Math.max(0.06, (L.indexOf(s[key]) + 1) / L.length)
    d.querySelector('.arc').style.strokeDashoffset = String(326.7 * (1 - f))
  })
  $$('.stepper').forEach(st => setVal(st.querySelector('.v'), st.dataset.key))
  $$('.tile, .switch').forEach(t => {
    const on = !!s[t.dataset.key]
    t.classList.toggle('on', on)
    t.setAttribute(t.getAttribute('role') === 'switch' ? 'aria-checked' : 'aria-pressed', on)
  })
  $$('.cards, .seg').forEach(c => c.querySelectorAll('button').forEach(b => { const on = String(s[c.dataset.key]) === b.dataset.v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on) }))
  // Prayer
  $('prayer').classList.toggle('dim', !s.prayerReminderEnabled)
  $('waitRow').hidden = s.prayerReminderLevel === 'free'
  $('waitLbl').textContent = s.prayerReminderLevel === 'locked' ? 'Shows for' : 'Wait'
  $('holdRow').hidden = s.prayerReminderLevel === 'locked'
  renderDay()
  // Sound
  $('mine').hidden = s.prayerReminderAudio !== 'custom'
  $('volRow').classList.toggle('dim', s.prayerReminderAudio === 'none')
  $('vol').value = Math.round((Number(s.prayerReminderVolume) || 0) * 100)
  $('vol').style.setProperty('--p', $('vol').value + '%')
  $('fileName').textContent = s.prayerCustomAudio ? 'My sound' + (s.prayerCustomAudio.match(/\.\w+$/) || [''])[0] : 'Choose a sound'
  // More
  const sw = $('swatches'); sw.textContent = ''
  for (const c of s.themeColors || []) {
    const b = document.createElement('button')
    const on = String(s.mainColor).toLowerCase() === c.toLowerCase()
    b.className = 'sw' + (on ? ' on' : '')
    b.style.setProperty('--c', c)
    b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', on); b.setAttribute('aria-label', c)
    b.dataset.c = c
    sw.appendChild(b)
  }
  for (const k of ['quranAyats', 'islamicReminders']) $('n-' + k).textContent = (s[k] || []).length
  if (sheetKey) renderSheet()
  $('pickRow').hidden = s.prayerReminderAudio !== 'ayah'
  if (cat) { if (!$('picker').hidden) renderCards(); else renderPickRow() }
}

// ---------- list editor
const parseItem = (key, v) => {
  if (key !== 'quranAyats' || !v.includes('|||')) return { text: v, ref: '' }
  const p = v.split('|||')
  return p.length >= 3 ? { text: p[1].trim(), ref: p[2].trim() } : { text: p[0].trim(), ref: (p[1] || '').trim() }
}
const packItem = (key, text, ref) => key === 'quranAyats' && ref ? `|||${text}|||${ref}` : text

function renderSheet () {
  const list = s[sheetKey] || []
  const ol = $('items'); ol.textContent = ''
  list.forEach((v, i) => {
    const it = parseItem(sheetKey, v)
    const li = document.createElement('li')
    if (i === editing) {
      const inp = document.createElement('textarea'); inp.value = it.text; inp.rows = 3; inp.className = 'edit'
      li.appendChild(inp)
      setTimeout(() => { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length) })
      const done = keep => {
        if (editing !== i) return
        editing = -1
        const t = inp.value.trim()
        if (keep && t && t !== it.text) { const l = [...list]; l[i] = packItem(sheetKey, t, it.ref); save(sheetKey, l) } else render()
      }
      inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); done(true) } if (e.key === 'Escape') done(false) })
      inp.addEventListener('blur', () => done(true))
    } else {
      const p = document.createElement('p'); p.textContent = it.text; p.tabIndex = 0
      p.addEventListener('click', () => { editing = i; renderSheet() })
      p.addEventListener('keydown', e => { if (e.key === 'Enter') { editing = i; renderSheet() } })
      li.appendChild(p)
      if (it.ref) { const r = document.createElement('small'); r.textContent = it.ref; li.appendChild(r) }
    }
    const x = document.createElement('button'); x.className = 'icon del'; x.setAttribute('aria-label', 'Remove')
    x.innerHTML = '<svg><use href="#i-x"/></svg>'
    x.addEventListener('click', () => {
      const l = [...list]; l.splice(i, 1); editing = -1
      save(sheetKey, l); window.settings.saveSettings(sheetKey === 'quranAyats' ? 'ayahIndex' : 'reminderIndex', 0)
    })
    li.appendChild(x)
    ol.appendChild(li)
  })
}
function openSheet (key) {
  sheetKey = key; editing = -1
  $('sheetTitle').textContent = key === 'quranAyats' ? 'Ayat' : 'Reminders'
  $('addRef').hidden = key !== 'quranAyats'
  $('sheet').hidden = false
  window.requestAnimationFrame(() => $('sheet').classList.add('open'))
  renderSheet()
  $('addText').focus()
}
function closeSheet () {
  sheetKey = null
  $('sheet').classList.remove('open')
  setTimeout(() => { if (!sheetKey) $('sheet').hidden = true }, 220)
}

// ---------- waveform illustration
function drawWave () {
  const bars = 46; let out = ''
  for (let i = 0; i < bars; i++) {
    const env = Math.sin(Math.PI * (i + 0.5) / bars)
    const h = 5 + 54 * env * (0.4 + 0.6 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6)))
    out += `<rect x="${(5 + i * 5.1).toFixed(1)}" y="${(36 - h / 2).toFixed(1)}" width="2.4" height="${h.toFixed(1)}" rx="1.2"/>`
  }
  $('wave').innerHTML = out
}

// ---------- ayah picker (choose only from the shared list; nothing is typed)
const THEME_ICON = { all: 'i-all', prayer: 'i-prayer', remembrance: 'i-heart', fear: 'i-flame', friday: 'i-cal' }
let cat = null
let filter = 'all'
let playing = null
const player = new Audio()
player.addEventListener('ended', () => { playing = null; renderCards() })

const chosen = () => cat ? (Array.isArray(s.prayerAyahs) && s.prayerAyahs.length ? s.prayerAyahs.filter(r => cat.ayat.some(a => a.ref === r)) : cat.ayat.map(a => a.ref)) : []
async function loadCatalog () {
  try { cat = await window.prayerCfg.ayat() } catch (_) { cat = null }
  renderPickRow()
}
function renderPickRow () {
  if (!cat) { $('pickCount').textContent = ''; return }
  const n = chosen().length
  $('pickCount').textContent = `${n} of ${cat.ayat.length}`
  const st = $('stack'); st.textContent = ''
  for (const t of ['prayer', 'remembrance', 'fear']) {
    if (!cat.ayat.some(a => a.theme === t && chosen().includes(a.ref))) continue
    const i = document.createElement('i'); i.innerHTML = `<svg><use href="#${THEME_ICON[t]}"/></svg>`; st.appendChild(i)
  }
}
function renderChips () {
  const box = $('chips'); box.textContent = ''
  const ch = chosen()
  const themes = cat.themes || [...new Set(cat.ayat.map(a => a.theme).filter(Boolean))].map(id => ({ id, name: id[0].toUpperCase() + id.slice(1) }))
  for (const t of [{ id: 'all', name: 'All' }, ...themes]) {
    const items = cat.ayat.filter(a => t.id === 'all' || a.theme === t.id)
    const b = document.createElement('button')
    b.className = 'chip' + (filter === t.id ? ' on' : '')
    b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', filter === t.id)
    b.dataset.f = t.id
    b.innerHTML = `<svg><use href="#${THEME_ICON[t.id] || 'i-book'}"/></svg>`
    const n = document.createElement('span'); n.textContent = ({ remembrance: 'Dhikr' })[t.id] || t.name
    const c = document.createElement('b'); c.textContent = items.filter(a => ch.includes(a.ref)).length
    b.append(n, c)
    box.appendChild(b)
  }
}
function renderCards () {
  if (!cat) return
  const ch = chosen()
  const list = cat.ayat.filter(a => filter === 'all' || a.theme === filter)
  const allOn = list.every(a => ch.includes(a.ref))
  $('bulk').textContent = allOn ? 'Clear' : 'Pick all'
  $('pkCount').textContent = `${ch.length}/${cat.ayat.length}`
  $('reciter').textContent = cat.reciter || ''
  const box = $('cardlist')
  const keep = new Map([...box.children].map(c => [c.dataset.ref, c]))
  box.textContent = ''
  for (const a of list) {
    const on = ch.includes(a.ref)
    let card = keep.get(a.ref)
    if (!card) {
      card = document.createElement('div'); card.className = 'acard'; card.dataset.ref = a.ref; card.tabIndex = 0
      card.setAttribute('role', 'checkbox')
      card.innerHTML = `<div class="ref"><svg class="th"><use href="#${THEME_ICON[a.theme] || 'i-book'}"/></svg><b></b><small></small></div><p></p><button class="play" aria-label="Listen"><span class="eq"><i></i><i></i><i></i></span><svg class="pl"><use href="#i-play"/></svg></button><span class="tick"><svg><use href="#i-check"/></svg></span>`
      card.querySelector('.ref b').textContent = a.ref
      card.querySelector('.ref small').textContent = a.surah
      card.querySelector('p').textContent = a.en
    }
    card.classList.toggle('on', on)
    card.classList.toggle('playing', playing === a.ref)
    card.setAttribute('aria-checked', on)
    box.appendChild(card)
  }
  renderChips()
  renderPickRow()
}
function toggleAyah (ref, card) {
  const ch = chosen()
  let next = ch.includes(ref) ? ch.filter(r => r !== ref) : [...ch, ref]
  if (!next.length) { card.classList.remove('nope'); card.getBoundingClientRect(); card.classList.add('nope'); return } // keep at least one
  next = cat.ayat.map(a => a.ref).filter(r => next.includes(r))
  save('prayerAyahs', next.length === cat.ayat.length ? null : next)
}
async function openPicker () {
  await loadCatalog()
  if (!cat) return
  filter = 'all'
  $('picker').hidden = false
  window.requestAnimationFrame(() => $('picker').classList.add('open'))
  renderCards()
}
function closePicker () {
  player.pause(); playing = null
  $('picker').classList.remove('open')
  setTimeout(() => { if (!$('picker').classList.contains('open')) $('picker').hidden = true }, 220)
}
function wirePicker () {
  $('pickRow').addEventListener('click', openPicker)
  $('pickerBack').addEventListener('click', closePicker)
  $('chips').addEventListener('click', e => { const c = e.target.closest('.chip'); if (!c) return; filter = c.dataset.f; $('cardlist').scrollTop = 0; renderCards() })
  $('bulk').addEventListener('click', () => {
    const list = cat.ayat.filter(a => filter === 'all' || a.theme === filter).map(a => a.ref)
    const ch = chosen()
    const allOn = list.every(r => ch.includes(r))
    let next = allOn ? ch.filter(r => !list.includes(r)) : [...new Set([...ch, ...list])]
    if (!next.length) next = [cat.ayat[0].ref]
    next = cat.ayat.map(a => a.ref).filter(r => next.includes(r))
    save('prayerAyahs', next.length === cat.ayat.length ? null : next)
  })
  $('cardlist').addEventListener('click', e => {
    const card = e.target.closest('.acard'); if (!card) return
    const ref = card.dataset.ref
    if (e.target.closest('.play')) {
      if (playing === ref) { player.pause(); playing = null } else {
        const a = cat.ayat.find(x => x.ref === ref)
        player.src = a.src; player.volume = Math.max(0.05, Number(s.prayerReminderVolume) || 0.8)
        player.play().catch(() => {}); playing = ref
      }
      return renderCards()
    }
    toggleAyah(ref, card)
  })
  $('cardlist').addEventListener('keydown', e => {
    const card = e.target.closest('.acard'); if (!card || e.target !== card) return
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggleAyah(card.dataset.ref, card) }
  })
}

function selectTab (name) {
  $$('.tabs [role=tab]').forEach(t => t.setAttribute('aria-selected', t.dataset.tab === name))
  $$('.pane').forEach(p => { p.hidden = p.id !== name })
  if (sheetKey) closeSheet()
  if (!$('picker').hidden) closePicker()
  if (name === 'prayer') loadToday()
}
async function loadToday () {
  try { today = await window.prayerCfg.today() } catch (_) { today = null }
  renderDay()
}

window.addEventListener('DOMContentLoaded', async () => {
  s = await window.settings.currentSettings()
  drawWave()
  render()
  loadToday()
  loadCatalog()
  wirePicker()
  window.screenrest.getVersion().then(v => { $('version').textContent = v ? 'v' + String(v).replace(/^v/, '') : '' })

  document.querySelector('.tabs').addEventListener('click', e => { const t = e.target.closest('[role=tab]'); if (t) selectTab(t.dataset.tab) })
  document.querySelector('.tabs').addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    const tabs = $$('.tabs [role=tab]'); const i = tabs.findIndex(t => t.getAttribute('aria-selected') === 'true')
    const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]
    selectTab(n.dataset.tab); n.focus()
  })

  document.body.addEventListener('click', e => {
    const step = e.target.closest('.dial .step button, .stepper button')
    if (step) { const key = step.closest('[data-key]').dataset.key; return stepLadder(key, step.classList.contains('up') ? 1 : -1) }
    const tog = e.target.closest('.tile, .switch')
    if (tog) return save(tog.dataset.key, !s[tog.dataset.key])
    const card = e.target.closest('.cards button, .seg button')
    if (card) { const key = card.parentElement.dataset.key; const v = card.dataset.v; return save(key, v === 'true' ? true : v === 'false' ? false : v) }
    const pr = e.target.closest('.day .pr')
    if (pr) { const on = { ...(s.prayerReminderPrayers || {}) }; on[pr.dataset.p] = on[pr.dataset.p] === false; return save('prayerReminderPrayers', on) }
    const sw = e.target.closest('.sw')
    if (sw) return save('mainColor', sw.dataset.c)
    const link = e.target.closest('.link[data-list]')
    if (link) return openSheet(link.dataset.list)
  })

  $('vol').addEventListener('input', () => $('vol').style.setProperty('--p', $('vol').value + '%'))
  $('vol').addEventListener('change', () => save('prayerReminderVolume', Number($('vol').value) / 100))
  $('pick').addEventListener('click', async () => {
    const f = await window.prayerCfg.pickAudio()
    if (f) { s.prayerCustomAudio = f; save('prayerReminderAudio', 'custom') }
  })
  $('preview').addEventListener('click', () => {
    $('preview').classList.remove('ping'); $('preview').getBoundingClientRect(); $('preview').classList.add('ping')
    window.prayerCfg.preview()
  })
  $('track').addEventListener('click', () => window.electronApi.openExternal('https://track-hozaifa.vercel.app/'))
  $('restore').addEventListener('click', () => window.screenrest.restoreDefaults())
  $('sheetBack').addEventListener('click', closeSheet)
  document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (!$('picker').hidden) closePicker(); else if (sheetKey && editing < 0) closeSheet() })
  $('addForm').addEventListener('submit', e => {
    e.preventDefault()
    const t = $('addText').value.trim(); if (!t) return
    save(sheetKey, [...(s[sheetKey] || []), packItem(sheetKey, t, $('addRef').value.trim())])
    $('addText').value = ''; $('addRef').value = ''
    const last = $('items').lastElementChild; if (last) last.scrollIntoView({ block: 'nearest' })
  })
})
