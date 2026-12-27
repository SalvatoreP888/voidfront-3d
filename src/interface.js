// Original vector lettering, sized to a 600-unit baseline.
export const logo = `<svg role="img" aria-label="Voidfront 2" viewBox="0 0 662 62" class="logo">
<g fill="currentColor" fill-rule="evenodd">
<path d="M0 2H17L35 42L53 2H70L43 60H27Z"/>
<path id="oval" d="M76 2H121L131 12V50L121 60H76L66 50V12ZM82 16V46H115V16Z"/>
<path d="M140 2H156V60H140Z"/>
<path d="M166 2H213L231 19V43L213 60H166ZM182 16V46H206L215 37V25L206 16Z"/>
<path d="M240 2H296V16H256V25H287V39H256V60H240Z"/>
<path d="M303 2H354L364 12V32L353 41L370 60H349L332 41H319V60H303ZM319 16V28H348V16Z"/>
<use href="#oval" x="307"/>
<path d="M447 2H463L496 37V2H512V60H496L463 25V60H447Z"/>
<path d="M519 2H577V16H556V60H540V16H519Z"/>
</g><path fill="#ff7337" d="M601 2H650L660 12V29L650 39H616V46H660V60H600V35L610 26H644V16H601Z"/></svg>`
const icons = {
  battle:
    'M2 2l5 1 12 12-4 4L3 7z M13 21l8-8m-4 4 5 5M14 7l4-4 4-1-1 5-4 4M3 13l8 8m-4-4-5 5m5-2 4-4',
  flagship: 'M4 21V3m1 1 7-2 8 3-1 10-7-3-7 2M3 21h5',
  flight: 'M1 15l3-6 3 6-3-1zM8 10l4-8 4 8-4-2zM17 15l3-6 3 6-3-1zM8 22l4-8 4 8-4-2z',
  measure: 'M2 7h20v10H2zM6 7v5m4-5v3m4-3v5m4-5v3',
  register: 'M2 4h20v16H2zM6 8h2m3 0h7M6 12h2m3 0h7M6 16h2m3 0h7',
  fleet: 'M12 2l5 11-5-3-5 3zM5 12l4 10-4-2-4 2zM19 12l4 10-4-2-4 2z',
  yard: 'M13 7a6 6 0 0 0-8-5l4 4-3 3-4-4a6 6 0 0 0 7 8l9 9 4-4-9-9zM14 15l4 4',
  log: 'M4 3h16v18H4z M8 8h8M8 12h8M8 16h4',
  settings: 'M3 6h5m4 0h9M3 12h11m4 0h3M3 18h4m4 0h10 M8 4h4v4H8z M14 10h4v4h-4z M7 16h4v4H7z',
  next: 'M6 4l8 8-8 8m7-16 8 8-8 8',
  back: 'M20 12H4M11 5l-7 7 7 7',
  close: 'M5 5l14 14M19 5 5 19',
  play: 'M6 3v18l14-9z',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  sound: 'M3 9h4l6-5v16l-6-5H3zM16 8q4 4 0 8m3-11q7 7 0 14',
  mute: 'M3 9h4l6-5v16l-6-5H3zM16 9l6 6m0-6-6 6',
  full: 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
  focus: 'M2 12h5m10 0h5M12 2v5m0 10v5M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0',
  plus: 'M4 12h16M12 4v16',
  minus: 'M4 12h16',
  save: 'M4 3h13l4 4v14H3V3h1M7 3v6h9V3M7 21v-8h10v8',
  shuffle: 'M2 6h4c6 0 6 12 12 12h4m-4-4 4 4-4 4M2 18h4l3-3m5-6 3-3h5m-4-4 4 4-4 4',
  cinema: 'M2 4h20v16H2zM3 8h18M3 16h18',
  replay: 'M3 10a9 9 0 1 1 2 8M3 3v7h7',
  help: 'M2 12a10 10 0 1 0 20 0 10 10 0 0 0-20 0M9 9a3 3 0 1 1 4 3q-1 1-1 2m0 3v.3',
  cube: 'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10',
  record: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  photo: 'M2 6h5l2-3h6l2 3h5v14H2z M16.5 13a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0 M18 9h1',
  route: 'M5 20l6-9 8-6m-8 6 8 8M12 4l7 1-1 7M12 20l7-1-1-7M5 16a2 2 0 1 0 0 4 2 2 0 1 0 0-4',
  map: 'M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3z M9 2v17M15 5v17',
  menu: 'M3 6h18M3 12h18M3 18h18',
  trash: 'M4 6h16M10 3h4M6 6l1 15h10l1-15m-7 4v7m4-7v7',
  chase: 'M3 18l9-14 9 14-9-5z M8 20l4-2 4 2',
  down: 'M4 9l8 8 8-8',
}
export const icon = (k) =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[k]}"/></svg>`
export const esc = (x) =>
  String(x)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
export const button = (act, title, symbol = '', cls = '', extra = '') =>
  `<button data-act="${act}" class="${cls}" ${extra}>${symbol ? icon(symbol) : ''}${title}</button>`
export const tool = (act, title, symbol = act, cls = '') =>
  button(act, '', symbol, 'tool ' + cls, `title="${title}" aria-label="${title}"`)
export const primary = (act, title, symbol) => button(act, title + icon('next'), symbol, 'primary')
export const options = (list, selected) =>
  list
    .map((v, i) => `<option value="${i}" ${i === selected ? 'selected' : ''}>${esc(v)}</option>`)
    .join('')
export const choose = (title, key, list, selected) =>
  `<label>${title}<select data-key="${key}">${options(list, selected)}</select></label>`
export const time = (tick) => {
  const seconds = Math.floor(tick / 2)
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => ('0' + n).slice(-2))
    .join(':')
}
export const sideLabel = (i) => (i ? 'Orange' : 'Blue')
export const stripe = '<i class="stripe"></i>'
export const libraryTitle = (name, buttons = '') =>
  `<header>${tool('home', 'Main menu', 'back')}<h1>${name}</h1><div class="grow"></div>${buttons}${tool('help', 'Field guide')}</header>`
export const fileOut = (obj, name) => {
  const blob = new Blob([JSON.stringify(obj)], { type: 'application/json' })
  download(blob, name + '.json')
}
export const download = (blob, name) => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem('vf2.' + key)) ?? fallback
  } catch {
    return fallback
  }
}
export const write = (key, v) => {
  try {
    localStorage.setItem('vf2.' + key, JSON.stringify(v))
    return true
  } catch {
    return false
  }
}
