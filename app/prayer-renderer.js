const $ = id => document.getElementById(id)
const isMain = new URLSearchParams(window.location.search).get('main') === '1'

window.addEventListener('DOMContentLoaded', async () => {
  const d = await window.prayer.data()
  $('name').textContent = d.name
  $('ayah').textContent = d.ayah
  $('ref').textContent = d.ref ? 'Qur\u2019an ' + d.ref : ''
  document.body.classList.add('in')

  if (isMain && d.audio) {
    const a = $('audio')
    a.src = d.audio.src
    a.volume = d.audio.volume
    const start = d.audio.start || 0
    const end = d.audio.end || 0
    a.addEventListener('loadedmetadata', () => { if (start) a.currentTime = start })
    a.addEventListener('timeupdate', () => {
      if (end && a.currentTime >= end) {
        if (d.audio.repeat) a.currentTime = start
        else a.pause()
      }
    })
    if (d.audio.repeat) a.addEventListener('ended', () => { a.currentTime = start; a.play().catch(() => {}) })
    a.play().catch(() => {})
  }

  const btn = $('dismiss')
  if (d.level === 'locked' && !d.preview) return // closes by itself
  btn.classList.remove('hidden')
  const wait = d.level === 'after' && !d.preview ? d.secs * 1000 : 0
  const opensAt = d.startedAt + wait
  const setLabel = () => { $('lbl').textContent = d.hold ? 'Hold' : 'Dismiss' }
  setLabel()
  if (wait > 0) {
    btn.classList.add('locked')
    btn.disabled = true
    btn.style.setProperty('--wait', Math.max(0, opensAt - Date.now()) + 'ms')
    window.requestAnimationFrame(() => btn.classList.add('opening'))
    setTimeout(() => { btn.disabled = false; btn.classList.remove('locked', 'opening') }, Math.max(0, opensAt - Date.now()))
  }

  if (!d.hold) {
    btn.addEventListener('click', () => { if (!btn.disabled) window.prayer.dismiss() })
    return
  }
  // Hold for one full second to dismiss.
  let t = null
  const start = e => {
    if (btn.disabled) return
    e.preventDefault()
    btn.classList.add('holding')
    t = setTimeout(() => { btn.classList.add('done'); window.prayer.dismiss() }, 1000)
  }
  const stop = () => { clearTimeout(t); t = null; btn.classList.remove('holding') }
  btn.addEventListener('pointerdown', start)
  btn.addEventListener('pointerup', stop)
  btn.addEventListener('pointerleave', stop)
  btn.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !t && !e.repeat) start(e) })
  btn.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') stop() })
})
