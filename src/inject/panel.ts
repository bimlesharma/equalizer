import { formatFrequency, TEN_BAND_CENTRES } from "../engine/frequencies"
import { type Profile, sanitizeProfile } from "../engine/profile"
import { applyDiscover, type DiscoverSound, markCustom } from "../engine/presets"
import { type Placement } from "./placement"

export type { Placement }

export type PanelView = {
  profile: Profile
  capturing: boolean
  error: string | null
}

export type PanelHandlers = {
  onEnable: () => void
  onDisable: () => void
  onProfile: (profile: Profile) => void
  onPlacement?: (placement: Placement) => void
  onRender?: () => void
  onPin?: (pinned: boolean) => void
  onOpen?: (open: boolean) => void
}

const CHART_W = 312
const CHART_H = 128
const CHART_PAD_X = 14
const CHART_PAD_Y = 24

const CSS = `
  :host {
    all: initial;
    --yt-bg: #ffffff;
    --yt-card: #f2f2f2;
    --yt-text: #0f0f0f;
    --yt-text-2: #606060;
    --yt-line: rgba(0, 0, 0, 0.1);
    --yt-hover: rgba(0, 0, 0, 0.06);
    --eq: #ff0033;
    --eq-ink: #ffffff;
    --eq-soft: rgba(255, 0, 51, 0.12);
    --shadow: 0 4px 32px rgba(0, 0, 0, 0.16);
    --track: #e5e5e5;
    color-scheme: light;
    font-family: Roboto, "YouTube Sans", Arial, sans-serif;
  }
  :host([data-theme="dark"]) {
    --yt-bg: #212121;
    --yt-card: #272727;
    --yt-text: #f1f1f1;
    --yt-text-2: #aaaaaa;
    --yt-line: rgba(255, 255, 255, 0.1);
    --yt-hover: rgba(255, 255, 255, 0.08);
    --eq: #ff4e45;
    --eq-ink: #ffffff;
    --eq-soft: rgba(255, 78, 69, 0.22);
    --shadow: 0 4px 32px rgba(0, 0, 0, 0.45);
    --track: #3f3f3f;
    color-scheme: dark;
  }
  * { box-sizing: border-box; }
  button, input, select { font: inherit; color: inherit; }
  .dock { position: relative; pointer-events: none; }
  .dock.place-float { width: 40px; height: 40px; }
  .dock.place-player { width: 48px; height: 48px; }
  .peek, .sheet, .places { pointer-events: auto; }
  .peek {
    width: 40px;
    height: 40px;
    border: 0;
    border-radius: 999px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    background: var(--yt-bg);
    color: var(--yt-text);
    box-shadow: var(--shadow);
    cursor: pointer;
    transition: background 160ms ease;
  }
  .peek:hover { background: var(--yt-hover); }
  .peek svg { width: 18px; height: 18px; flex: none; overflow: visible; }
  .peek .bar {
    fill: currentColor;
    transform-box: fill-box;
    transform-origin: center;
    --near: 0.32;
  }
  .peek .bar.mid { fill: var(--eq); --near: 0.24; }
  .peek .bar:nth-child(3) { --near: 0.38; }
  :host([data-playing]) .peek .bar { animation: eq-live 0.85s ease-in-out infinite; }
  :host([data-playing]) .peek .bar:nth-child(1) { animation-duration: 0.72s; }
  :host([data-playing]) .peek .bar:nth-child(2) { animation-duration: 0.98s; animation-delay: -0.26s; }
  :host([data-playing]) .peek .bar:nth-child(3) { animation-duration: 0.8s; animation-delay: -0.5s; }
  @keyframes eq-live {
    0%, 100% { transform: scaleY(var(--near)); }
    50% { transform: scaleY(1); }
  }
  .peek-label { display: none; font-size: 14px; font-weight: 500; }
  .sheet {
    position: absolute;
    right: 0;
    bottom: 40px;
    width: min(344px, calc(100vw - 32px));
    max-height: min(680px, calc(100vh - 96px));
    overflow: auto;
    overscroll-behavior: contain;
    padding: 12px;
    border-radius: 12px;
    background: var(--yt-bg);
    color: var(--yt-text);
    border: 1px solid var(--yt-line);
    box-shadow: var(--shadow);
    opacity: 0;
    visibility: hidden;
    transform: translateY(8px) scale(0.98);
    transform-origin: bottom right;
    pointer-events: none;
    transition: opacity 120ms ease, transform 120ms ease, visibility 0s linear 120ms;
  }
  .dock.place-player .peek {
    width: 48px;
    height: 48px;
    border-radius: 0;
    background: transparent;
    color: #fff;
    box-shadow: none;
  }
  .dock.place-player .peek:hover { background: rgba(255, 255, 255, 0.18); transform: none; }
  .dock.place-player .peek svg { width: 22px; height: 22px; }
  .dock.place-player .sheet {
    width: min(344px, calc(100vw - 24px));
    max-height: min(560px, calc(100vh - 140px));
  }
  .dock.place-sidebar { width: 100%; }
  .dock.place-sidebar .peek {
    width: 100%;
    height: 40px;
    justify-content: flex-start;
    padding: 0 12px;
    border-radius: 10px;
    box-shadow: none;
  }
  .dock.place-sidebar .peek:hover { transform: none; }
  .dock.place-sidebar .peek-label { display: block; }
  .sheet::before {
    content: "";
    position: absolute;
    left: 0;
    right: 0;
    height: 16px;
    bottom: -16px;
    pointer-events: none;
  }
  .dock.open .sheet::before { pointer-events: auto; }
  .dock.place-sidebar .sheet::before { bottom: auto; top: -16px; }
  .dock.pinned.place-player .sheet::before,
  .dock.pinned.place-sidebar .sheet::before { display: none; }
  .dock.place-sidebar .sheet {
    top: 40px;
    bottom: auto;
    width: min(400px, 100%);
    max-height: min(70vh, 680px);
    transform: translateY(-6px) scale(0.98);
    transform-origin: top right;
  }
  .dock.open .sheet {
    opacity: 1;
    visibility: visible;
    transform: none;
    pointer-events: auto;
    transition-delay: 0s;
  }
  .dock.pinned.place-player .peek,
  .dock.pinned.place-sidebar .peek { display: none; }
  .dock.pinned.place-player .sheet,
  .dock.pinned.place-sidebar .sheet {
    position: relative;
    top: auto;
    right: auto;
    bottom: auto;
    left: auto;
    width: 100%;
    max-height: min(70vh, 680px);
    margin-top: 0;
    opacity: 1;
    visibility: visible;
    transform: none;
    pointer-events: auto;
  }
  .dock.pinned.place-player,
  .dock.pinned.place-sidebar { width: 100%; height: auto; }
  .pin {
    width: 32px;
    height: 32px;
    border: 0;
    border-radius: 50%;
    display: grid;
    place-items: center;
    padding: 0;
    background: transparent;
    color: var(--yt-text-2);
    cursor: pointer;
  }
  .pin svg { width: 18px; height: 18px; display: block; }
  .pin .pin-fill { display: none; }
  .pin:hover { background: var(--yt-hover); }
  .pin[aria-pressed="true"] { background: var(--eq-soft); color: var(--eq); }
  .pin[aria-pressed="true"] .pin-line { display: none; }
  .pin[aria-pressed="true"] .pin-fill { display: block; }
  @media (prefers-reduced-motion: reduce) {
    .peek, .sheet, .switch i, .curve, .fill { transition: none; }
    .peek .bar { animation: none; }
  }
  .head { display: flex; align-items: center; gap: 8px; }
  h1 { margin: 0; flex: 1; font-size: 16px; font-weight: 500; letter-spacing: 0; }
  .status { min-height: 1.3em; margin: 6px 0 10px; color: var(--yt-text-2); font-size: 12px; }
  .status.error { color: #ff4e45; }
  .card {
    background: var(--yt-card);
    border-radius: 12px;
    padding: 10px;
    margin-top: 8px;
  }
  .chart { width: 100%; height: auto; display: block; touch-action: none; cursor: ns-resize; }
  .gridline { stroke: var(--yt-line); stroke-width: 1; }
  .fill { fill: url(#eq-fill); transition: d 160ms ease; }
  .curve {
    fill: none;
    stroke: var(--eq);
    stroke-width: 2.5;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-dasharray: 720;
    stroke-dashoffset: 720;
  }
  .dock.open .curve { stroke-dashoffset: 0; transition: stroke-dashoffset 520ms ease, d 160ms ease; }
  .point { fill: var(--eq); stroke: var(--yt-bg); stroke-width: 2; }
  .db, .hz { fill: var(--yt-text-2); font-size: 9px; font-family: Roboto, Arial, sans-serif; }
  .db { fill: var(--eq); font-weight: 500; }
  .select, .sound {
    width: 100%;
    margin-top: 8px;
    border: 1px solid var(--yt-line);
    background: var(--yt-bg);
    border-radius: 8px;
    padding: 8px 10px;
    outline: none;
  }
  .select:focus, .sound:focus-visible { border-color: var(--eq); }
  .discover {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 10px;
    text-align: left;
    border: 0;
    background: transparent;
    padding: 0;
    cursor: pointer;
  }
  .discover strong { display: block; font-size: 14px; font-weight: 500; }
  .discover span { display: block; color: var(--yt-text-2); font-size: 12px; margin-top: 2px; }
  .mark {
    width: 32px;
    height: 32px;
    border-radius: 999px;
    display: grid;
    place-items: center;
    background: var(--eq-soft);
    color: var(--eq);
    flex: none;
  }
  .chevron { margin-left: auto; color: var(--yt-text-2); transition: transform 180ms ease; }
  .discover[aria-expanded="true"] .chevron { transform: rotate(90deg); }
  .sounds { display: grid; gap: 4px; margin-top: 8px; }
  .sound {
    margin: 0;
    cursor: pointer;
    text-align: left;
    transition: background 140ms ease, border-color 140ms ease;
  }
  .sound:hover { background: var(--yt-hover); }
  .sound[aria-current="true"] { border-color: var(--eq); background: var(--eq-soft); }
  .sound small { display: block; color: var(--yt-text-2); margin-top: 2px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; font-weight: 500; }
  .readout { margin: 8px 0 0; color: var(--yt-text-2); font-size: 12px; }
  input[type="range"] {
    width: 100%;
    margin: 8px 0 0;
    accent-color: var(--eq);
  }
  .switch {
    width: 36px;
    height: 20px;
    border: 0;
    border-radius: 999px;
    background: var(--track);
    position: relative;
    cursor: pointer;
    flex: none;
    transition: background 160ms ease;
  }
  .switch[aria-checked="true"] { background: var(--eq); }
  .switch i {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: #fff;
    transition: transform 180ms cubic-bezier(0.2, 0, 0, 1);
  }
  .switch[aria-checked="true"] i { transform: translateX(16px); }
  .places {
    display: grid;
    grid-template-columns: 1fr 1fr 1fr;
    gap: 4px;
    margin-top: 8px;
    padding: 4px;
    border-radius: 10px;
    background: var(--yt-card);
  }
  .places button {
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--yt-text-2);
    padding: 6px 4px;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
  }
  .places button[aria-pressed="true"] {
    background: var(--yt-bg);
    color: var(--eq);
    box-shadow: 0 0 0 1px var(--yt-line);
  }
  @media (max-width: 420px) {
    .grid { grid-template-columns: 1fr; }
    .dock.place-float .sheet,
    .dock.place-player .sheet { width: min(344px, calc(100vw - 32px)); }
    .dock.place-sidebar .sheet { width: min(400px, 100%); }
  }
`

function formatDb(db: number): string {
  const rounded = Math.round(db * 10) / 10
  const text = rounded.toFixed(1)
  return rounded > 0 ? `+${text}` : text
}

function formatBalance(value: number): string {
  if (value === 0) return "Center"
  return value > 0 ? `Right ${value}` : `Left ${Math.abs(value)}`
}

function xFor(index: number): number {
  return CHART_PAD_X + (index * (CHART_W - CHART_PAD_X * 2)) / (TEN_BAND_CENTRES.length - 1)
}

function yFor(db: number): number {
  const span = CHART_H - CHART_PAD_Y * 2
  return CHART_PAD_Y + ((15 - db) / 30) * span
}

function smoothPath(points: Array<{ x: number; y: number }>): string {
  let path = `M ${points[0].x} ${points[0].y}`
  for (let index = 0; index < points.length - 1; index++) {
    const previous = points[index - 1] ?? points[index]
    const current = points[index]
    const next = points[index + 1]
    const after = points[index + 2] ?? next
    const c1x = current.x + (next.x - previous.x) / 6
    const c1y = current.y + (next.y - previous.y) / 6
    const c2x = next.x - (after.x - current.x) / 6
    const c2y = next.y - (after.y - current.y) / 6
    path += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${next.x} ${next.y}`
  }
  return path
}

function readTheme(): "light" | "dark" {
  if (document.documentElement.hasAttribute("dark")) return "dark"
  if (document.querySelector("ytd-app, ytd-masthead")) return "light"
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}

export function mountPanel(shadow: ShadowRoot, sounds: readonly DiscoverSound[], handlers: PanelHandlers) {
  const style = document.createElement("style")
  style.textContent = CSS
  const root = document.createElement("div")
  root.className = "dock place-float"
  shadow.append(style, root)

  let pinned = false
  let over = false
  let discoverOpen = false
  let dragging = false
  let shown = false
  let closeTimer = 0
  let pointerX = 0
  let pointerY = 0
  let savedPlacement: Placement = "float"
  let activePlacement: Placement = "float"
  let view: PanelView = {
    profile: sanitizeProfile(null),
    capturing: false,
    error: null,
  }

  const applyTheme = () => {
    shadow.host.setAttribute("data-theme", readTheme())
  }
  applyTheme()
  const themeObserver = new MutationObserver(applyTheme)
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["dark", "style", "class"] })
  const themeMedia = window.matchMedia("(prefers-color-scheme: dark)")
  themeMedia.addEventListener("change", applyTheme)

  const stopKeys = (event: Event) => {
    if (event.composedPath().includes(root)) event.stopPropagation()
  }
  window.addEventListener("keydown", stopKeys, true)
  window.addEventListener("keyup", stopKeys, true)
  window.addEventListener("pointerup", (event) => {
    dragging = false
    if (event instanceof PointerEvent) {
      pointerX = event.clientX
      pointerY = event.clientY
    }
    settle()
  })
  window.addEventListener("pointerover", (event) => {
    if (!(event instanceof PointerEvent) || !isOurs(event.target)) return
    pointerX = event.clientX
    pointerY = event.clientY
    window.clearTimeout(closeTimer)
    if (over) return
    over = true
    sync()
  }, true)
  window.addEventListener("pointerout", (event) => {
    if (!(event instanceof PointerEvent)) return
    pointerX = event.clientX
    pointerY = event.clientY
    if (dragging || pinned || isOurs(event.relatedTarget)) return
    window.clearTimeout(closeTimer)
    closeTimer = window.setTimeout(settle, 120)
  }, true)
  root.addEventListener("focusin", () => {
    window.clearTimeout(closeTimer)
    if (over) return
    over = true
    sync()
  })
  root.addEventListener("focusout", (event) => {
    if (pinned || dragging || isOurs(event.relatedTarget)) return
    window.clearTimeout(closeTimer)
    closeTimer = window.setTimeout(settle, 120)
  })

  function isOurs(node: EventTarget | null): boolean {
    if (!(node instanceof Node)) return false
    return node === shadow.host || shadow.host.contains(node) || root.contains(node)
  }

  function settle() {
    if (dragging || pinned) {
      sync()
      return
    }
    over = isOurs(document.elementFromPoint(pointerX, pointerY))
    sync()
  }

  function sync() {
    const open = pinned || over || dragging
    root.classList.toggle("open", open)
    root.classList.toggle("pinned", pinned)
    const peekButton = root.querySelector(".peek")
    if (peekButton instanceof HTMLButtonElement) peekButton.setAttribute("aria-expanded", String(open))
    const pinButton = root.querySelector(".pin")
    if (pinButton instanceof HTMLButtonElement) {
      pinButton.setAttribute("aria-pressed", String(pinned))
      pinButton.title = pinned ? "Unpin" : "Pin"
      pinButton.setAttribute("aria-label", pinned ? "Unpin" : "Pin")
    }
    if (open === shown) return
    shown = open
    if (!open && shadow.activeElement instanceof HTMLElement) shadow.activeElement.blur()
    handlers.onOpen?.(open)
  }

  function emit(profile: Profile) {
    view = { ...view, profile }
    handlers.onProfile(profile)
  }

  function patchStatus() {
    const status = root.querySelector("[data-role='status']")
    if (status) {
      status.textContent = view.error ?? (view.capturing ? "This tab is playing through the equalizer." : "Turn on to equalize this video.")
      status.className = view.error ? "status error" : "status"
    }
    const enable = root.querySelector("[data-role='enable']")
    if (enable instanceof HTMLButtonElement) enable.setAttribute("aria-checked", String(view.capturing))
  }

  function render() {
    root.replaceChildren()
    const profile = view.profile

    const sheet = document.createElement("div")
    sheet.className = "sheet"
    sheet.setAttribute("role", "dialog")
    sheet.setAttribute("aria-label", "Equalizer")

    const head = document.createElement("div")
    head.className = "head"
    const title = document.createElement("h1")
    title.textContent = "Equalizer"
    const pin = document.createElement("button")
    pin.type = "button"
    pin.className = "pin"
    pin.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="pin-line" d="M16 12V4h1V2H7v2h1v8l-2 2v2h5.2v6l.8 1 .8-1v-6H18v-2l-2-2zm-7.2 2L10 12.8V4h4v8.8l1.2 1.2H8.8z"/><path class="pin-fill" d="M16 9V4h1c.55 0 1-.45 1-1s-.45-1-1-1H7c-.55 0-1 .45-1 1s.45 1 1 1h1v5c0 1.66-1.34 3-3 3v2h5.97v7l1 1 1-1v-7H19v-2c-1.66 0-3-1.34-3-3z"/></svg>`
    pin.setAttribute("aria-pressed", String(pinned))
    pin.title = pinned ? "Unpin" : "Pin"
    pin.setAttribute("aria-label", pinned ? "Unpin" : "Pin")
    pin.addEventListener("click", () => {
      pinned = !pinned
      sync()
      handlers.onPin?.(pinned)
      window.requestAnimationFrame(settle)
    })
    head.append(title, pin, toggle(view.capturing, (on) => {
      if (on) handlers.onEnable()
      else handlers.onDisable()
    }, "enable"))

    const status = document.createElement("p")
    status.className = view.error ? "status error" : "status"
    status.dataset.role = "status"
    status.textContent = view.error ?? (view.capturing ? "This tab is playing through the equalizer." : "Turn on to equalize this video.")

    const chartCard = document.createElement("section")
    chartCard.className = "card"
    chartCard.append(curve(profile))

    const select = document.createElement("select")
    select.className = "select"
    const custom = document.createElement("option")
    custom.value = ""
    custom.textContent = "Custom"
    select.append(custom)
    for (const sound of sounds) {
      const option = document.createElement("option")
      option.value = sound.id
      option.textContent = sound.name
      select.append(option)
    }
    select.value = profile.isCustomSelected ? "" : (profile.presetId ?? "")
    select.addEventListener("change", () => {
      const sound = sounds.find((item) => item.id === select.value)
      if (!sound) {
        emit(markCustom(view.profile))
        render()
        return
      }
      emit(applyDiscover(view.profile, sound))
      render()
    })

    const discover = document.createElement("section")
    discover.className = "card"
    const discoverButton = document.createElement("button")
    discoverButton.type = "button"
    discoverButton.className = "discover"
    discoverButton.setAttribute("aria-expanded", String(discoverOpen))
    discoverButton.innerHTML = `<span class="mark" aria-hidden="true">♪</span><span><strong>Discover sounds</strong><span>Try a sound on this video and keep the one you like</span></span><span class="chevron" aria-hidden="true">›</span>`
    discoverButton.addEventListener("click", () => {
      discoverOpen = !discoverOpen
      render()
    })
    discover.append(discoverButton)
    if (discoverOpen) {
      const list = document.createElement("div")
      list.className = "sounds"
      for (const sound of sounds) {
        const button = document.createElement("button")
        button.type = "button"
        button.className = "sound"
        if (profile.presetId === sound.id && !profile.isCustomSelected) button.setAttribute("aria-current", "true")
        button.innerHTML = `${sound.name}<small>${sound.desc}</small>`
        button.addEventListener("click", () => {
          emit(applyDiscover(view.profile, sound))
          render()
        })
        list.append(button)
      }
      discover.append(list)
    }

    const grid = document.createElement("div")
    grid.className = "grid"
    grid.append(
      controlCard("Bass boost", profile.isBassBoostEnabled, (on) => emit({ ...view.profile, isBassBoostEnabled: on }), [
        slider(0, 100, 1, profile.bassBoostValue, (value) => profile.isBassBoostEnabled || value !== profile.bassBoostValue ? String(value) : "Off", (bassBoostValue) => {
          emit(markCustom({ ...view.profile, isBassBoostEnabled: true, bassBoostValue }))
        }),
        slider(10, 250, 1, profile.bassFrequency, (value) => `${value} Hz`, (bassFrequency) => {
          emit({ ...view.profile, bassFrequency })
        }),
      ]),
      controlCard("Loudness", profile.isLoudnessEnabled, (on) => emit({ ...view.profile, isLoudnessEnabled: on }), [
        slider(0, 100, 1, profile.loudnessValue, (value) => profile.isLoudnessEnabled || value !== profile.loudnessValue ? String(value) : "Off", (loudnessValue) => {
          emit(markCustom({ ...view.profile, isLoudnessEnabled: true, loudnessValue }))
        }),
      ]),
    )

    const balance = controlCard("Audio balance", profile.isAudioBalanceEnabled, (on) => {
      emit({ ...view.profile, isAudioBalanceEnabled: on })
    }, [
      slider(-100, 100, 1, profile.audioBalanceValue, (value) => formatBalance(value), (audioBalanceValue) => {
        emit({ ...view.profile, isAudioBalanceEnabled: true, audioBalanceValue })
      }),
    ])

    sheet.append(head, status, chartCard, select, discover, grid, balance, places())

    const peek = document.createElement("button")
    peek.type = "button"
    peek.className = "peek"
    peek.title = "Equalizer"
    peek.setAttribute("aria-expanded", String(pinned || over || dragging))
    peek.innerHTML = `<svg viewBox="0 0 18 18" aria-hidden="true"><rect class="bar" x="1.6" y="5" width="3.2" height="8" rx="1.6"/><rect class="bar mid" x="7.4" y="3" width="3.2" height="12" rx="1.6"/><rect class="bar" x="13.2" y="4" width="3.2" height="10" rx="1.6"/></svg><span class="peek-label">Equalizer</span>`
    peek.addEventListener("pointerdown", (event) => {
      event.preventDefault()
      event.stopPropagation()
    })

    root.append(peek, sheet)
    sync()
    handlers.onRender?.()
  }

  function places() {
    const bar = document.createElement("div")
    bar.className = "places"
    bar.setAttribute("role", "group")
    bar.setAttribute("aria-label", "Equalizer position")
    const options: Array<[Placement, string]> = [
      ["player", "Player"],
      ["sidebar", "Sidebar"],
      ["float", "Floating"],
    ]
    for (const [value, label] of options) {
      const button = document.createElement("button")
      button.type = "button"
      button.dataset.place = value
      button.textContent = label
      button.setAttribute("aria-pressed", String(value === savedPlacement))
      button.addEventListener("click", () => {
        setPlacement(value, value)
        handlers.onPlacement?.(value)
      })
      bar.append(button)
    }
    return bar
  }

  function setPlacement(nextSaved: Placement, nextActive: Placement = nextSaved) {
    savedPlacement = nextSaved
    activePlacement = nextActive
    root.classList.remove("place-player", "place-sidebar", "place-float")
    root.classList.add(`place-${activePlacement}`)
    root.querySelectorAll<HTMLButtonElement>("[data-place]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.place === savedPlacement))
    })
  }

  function curve(profile: Profile) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg")
    svg.setAttribute("viewBox", `0 0 ${CHART_W} ${CHART_H + 18}`)
    svg.setAttribute("class", "chart")
    svg.setAttribute("role", "slider")
    svg.setAttribute("aria-label", "Equalizer curve")
    svg.setAttribute("aria-valuemin", "-15")
    svg.setAttribute("aria-valuemax", "15")

    const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs")
    defs.innerHTML = `<linearGradient id="eq-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color: var(--eq); stop-opacity: 0.35"/><stop offset="1" style="stop-color: var(--eq); stop-opacity: 0.02"/></linearGradient>`
    const zero = document.createElementNS("http://www.w3.org/2000/svg", "line")
    zero.setAttribute("class", "gridline")
    zero.setAttribute("x1", String(CHART_PAD_X))
    zero.setAttribute("x2", String(CHART_W - CHART_PAD_X))
    zero.setAttribute("y1", String(yFor(0)))
    zero.setAttribute("y2", String(yFor(0)))
    const fill = document.createElementNS("http://www.w3.org/2000/svg", "path")
    fill.setAttribute("class", "fill")
    const line = document.createElementNS("http://www.w3.org/2000/svg", "path")
    line.setAttribute("class", "curve")
    svg.append(defs, zero, fill, line)

    const labels: SVGTextElement[] = []
    const dots: SVGCircleElement[] = []
    TEN_BAND_CENTRES.forEach((frequency, index) => {
      const anchor = index === 0 ? "start" : index === TEN_BAND_CENTRES.length - 1 ? "end" : "middle"
      const label = document.createElementNS("http://www.w3.org/2000/svg", "text")
      label.setAttribute("class", "db")
      label.setAttribute("text-anchor", anchor)
      labels.push(label)
      const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle")
      dot.setAttribute("class", "point")
      dot.setAttribute("r", "4.5")
      dots.push(dot)
      const hz = document.createElementNS("http://www.w3.org/2000/svg", "text")
      hz.setAttribute("class", "hz")
      hz.setAttribute("text-anchor", anchor)
      hz.setAttribute("x", String(xFor(index)))
      hz.setAttribute("y", String(CHART_H + 14))
      hz.textContent = formatFrequency(frequency)
      svg.append(label, dot, hz)
    })

    const draw = (levels: number[]) => {
      const points = levels.map((level, index) => ({ x: xFor(index), y: yFor(level) }))
      const linePath = smoothPath(points)
      const floor = yFor(-15)
      fill.setAttribute("d", `${linePath} L ${points[points.length - 1].x} ${floor} L ${points[0].x} ${floor} Z`)
      line.setAttribute("d", linePath)
      points.forEach((point, index) => {
        labels[index].setAttribute("x", String(point.x))
        labels[index].setAttribute("y", "13")
        labels[index].textContent = formatDb(levels[index])
        dots[index].setAttribute("cx", String(point.x))
        dots[index].setAttribute("cy", String(point.y))
      })
    }
    draw(profile.eqBandLevels)

    const move = (event: PointerEvent) => {
      const rect = svg.getBoundingClientRect()
      const x = ((event.clientX - rect.left) / rect.width) * CHART_W
      const y = ((event.clientY - rect.top) / rect.height) * (CHART_H + 18)
      let index = 0
      let best = Infinity
      for (let band = 0; band < TEN_BAND_CENTRES.length; band++) {
        const distance = Math.abs(x - xFor(band))
        if (distance < best) {
          best = distance
          index = band
        }
      }
      const db = 15 - ((y - CHART_PAD_Y) / (CHART_H - CHART_PAD_Y * 2)) * 30
      const gain = Math.round(Math.min(15, Math.max(-15, db)) * 10) / 10
      const levels = view.profile.eqBandLevels.slice()
      levels[index] = gain
      draw(levels)
      emit(markCustom({ ...view.profile, isEqEnabled: true, eqBandLevels: levels }))
      const preset = root.querySelector("select")
      if (preset instanceof HTMLSelectElement) preset.value = ""
    }
    svg.addEventListener("pointerdown", (event) => {
        dragging = true
        sync()
        svg.setPointerCapture(event.pointerId)
      move(event)
    })
    svg.addEventListener("pointermove", (event) => {
      if (!dragging || !svg.hasPointerCapture(event.pointerId)) return
      move(event)
    })
    return svg
  }

  function toggle(on: boolean, change: (on: boolean) => void, role?: string) {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "switch"
    button.setAttribute("role", "switch")
    button.setAttribute("aria-checked", String(on))
    if (role) button.dataset.role = role
    button.innerHTML = "<i></i>"
    button.addEventListener("click", () => {
      const next = button.getAttribute("aria-checked") !== "true"
      button.setAttribute("aria-checked", String(next))
      change(next)
    })
    return button
  }

  function slider(min: number, max: number, step: number, value: number, caption: (value: number) => string, onInput: (value: number) => void) {
    const wrap = document.createElement("label")
    const readout = document.createElement("div")
    readout.className = "readout"
    readout.textContent = caption(value)
    const input = document.createElement("input")
    input.type = "range"
    input.min = String(min)
    input.max = String(max)
    input.step = String(step)
    input.value = String(value)
    input.addEventListener("pointerdown", () => {
      dragging = true
      sync()
    })
    input.addEventListener("input", () => {
      const next = Number(input.value)
      onInput(next)
      readout.textContent = caption(next)
      wrap.closest(".card")?.querySelector(".switch")?.setAttribute("aria-checked", "true")
    })
    wrap.append(readout, input)
    return wrap
  }

  function controlCard(name: string, on: boolean, change: (on: boolean) => void, controls: HTMLElement[]) {
    const card = document.createElement("section")
    card.className = "card"
    const head = document.createElement("div")
    head.className = "card-head"
    const label = document.createElement("span")
    label.textContent = name
    head.append(label, toggle(on, change))
    card.append(head, ...controls)
    return card
  }

  render()
  return {
    setPlacement,
    update(next: PanelView) {
      const keepLocal = dragging || shadow.activeElement !== null
      view = keepLocal ? { ...next, profile: view.profile } : next
      if (keepLocal) {
        patchStatus()
        return
      }
      render()
    },
  }
}
