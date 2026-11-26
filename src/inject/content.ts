import { sanitizeProfile } from "../engine/profile"
import { DISCOVER_SOUNDS } from "../engine/presets"
import type { PanelPush, WorkerResponse } from "../protocol"
import { mountPanel, type Placement } from "./panel"
import { resolvePlacement } from "./placement"

const HOST_ID = "equilizer-root"
const PLACEMENT_KEY = "placement"

document.getElementById(HOST_ID)?.remove()

const host = document.createElement("div")
host.id = HOST_ID
document.documentElement.append(host)

const shadow = host.attachShadow({ mode: "open" })

let lastProfile = sanitizeProfile(null)
let lastCapturing = false
let saved: Placement = "player"
let active: Placement = "float"
let placing = false
let docked = false

const panel = mountPanel(shadow, DISCOVER_SOUNDS, {
  onEnable: () => {
    void request({ type: "enable" })
  },
  onDisable: () => {
    void request({ type: "disable" })
  },
  onProfile: (profile) => {
    lastProfile = profile
    void request({ type: "set-profile", profile })
  },
  onPlacement: (placement) => {
    saved = placement
    void chrome.storage.local.set({ [PLACEMENT_KEY]: placement })
    place()
  },
  onPin: (next) => {
    docked = next
    place()
  },
  onOpen: (open) => {
    if (open) alignSheet()
    if (open && active === "player" && !docked) holdChrome()
    else releaseChrome()
  },
  onRender: () => alignSheet(),
})

function show(response: WorkerResponse) {
  if (!response?.state?.profile) return
  lastProfile = sanitizeProfile(response.state.profile)
  lastCapturing = response.activeHere
  panel.update({
    profile: lastProfile,
    capturing: lastCapturing,
    error: response.error ?? response.state.error,
  })
}

async function request(message: { type: string; profile?: unknown }) {
  try {
    const response = (await chrome.runtime.sendMessage(message)) as WorkerResponse
    show(response)
  } catch (error) {
    panel.update({
      profile: lastProfile,
      capturing: lastCapturing,
      error: error instanceof Error ? error.message : "Equilizer could not reach the extension.",
    })
  }
}

chrome.runtime.onMessage.addListener((message: PanelPush) => {
  if (message?.target !== "panel" || message.type !== "state") return
  show({
    ok: message.state.error === null,
    state: message.state,
    activeHere: message.activeHere,
    error: message.state.error ?? undefined,
  })
})

function keepAlive() {
  try {
    const port = chrome.runtime.connect({ name: "equilizer" })
    const beat = window.setInterval(() => {
      try {
        port.postMessage("ping")
      } catch {
        window.clearInterval(beat)
      }
    }, 15000)
    port.onDisconnect.addListener(() => {
      window.clearInterval(beat)
      window.setTimeout(keepAlive, 1000)
    })
  } catch {
    window.setTimeout(keepAlive, 1000)
  }
}

function isPlacement(value: unknown): value is Placement {
  return value === "player" || value === "sidebar" || value === "float"
}

function playerSlot(): HTMLElement | null {
  const controls = document.querySelector("#movie_player .ytp-right-controls")
  return controls instanceof HTMLElement ? controls : null
}

function sidebarSlot(): HTMLElement | null {
  const slot = document.querySelector("ytd-watch-flexy #secondary-inner") ?? document.querySelector("#secondary")
  return slot instanceof HTMLElement ? slot : null
}

function fullscreenPlayer(): boolean {
  const player = document.getElementById("movie_player")
  if (!player) return false
  return player.classList.contains("ytp-fullscreen") || document.fullscreenElement === player
}

function sidebarOpen(slot: HTMLElement): boolean {
  const box = slot.getBoundingClientRect()
  return box.width > 80 && box.height > 40 && !fullscreenPlayer()
}

function reflowing(mode: Placement): boolean {
  return docked && mode !== "float" && !(mode === "player" && fullscreenPlayer())
}

function paintHost(mode: Placement) {
  const reflow = reflowing(mode)
  const next = new Map<string, string>([
    ["pointer-events", "none"],
    ["margin", "0"],
  ])
  if (mode === "float") {
    next.set("position", "fixed")
    next.set("right", "16px")
    next.set("bottom", `calc(24px + ${miniplayerLift()})`)
    next.set("top", "auto")
    next.set("left", "auto")
    next.set("z-index", "2147483646")
    next.set("width", "40px")
    next.set("height", "40px")
    next.set("display", "block")
  } else if (reflow && mode === "player") {
    next.set("position", "relative")
    next.set("top", "auto")
    next.set("right", "auto")
    next.set("bottom", "auto")
    next.set("left", "auto")
    next.set("z-index", "3")
    next.set("width", "100%")
    next.set("height", "auto")
    next.set("display", "block")
    next.set("margin", "0 0 12px")
  } else if (mode === "player") {
    next.set("position", "relative")
    next.set("top", "auto")
    next.set("right", "auto")
    next.set("bottom", "auto")
    next.set("left", "auto")
    next.set("z-index", "30")
    next.set("width", "48px")
    next.set("height", "48px")
    next.set("display", "block")
    next.set("flex", "0 0 48px")
  } else {
    next.set("position", "relative")
    next.set("top", "auto")
    next.set("right", "auto")
    next.set("bottom", "auto")
    next.set("left", "auto")
    next.set("z-index", "5")
    next.set("width", "100%")
    next.set("height", "auto")
    next.set("display", "block")
    next.set("margin", "8px 0")
  }
  for (const property of ["position", "top", "right", "bottom", "left", "z-index", "width", "height", "max-height", "overflow", "display", "flex", "margin", "pointer-events"]) {
    const value = next.get(property)
    if (value === undefined) host.style.removeProperty(property)
    else if (host.style.getPropertyValue(property) !== value) host.style.setProperty(property, value, "important")
  }
}

function miniplayerLift(): string {
  const mini = document.querySelector("ytd-miniplayer")
  if (!(mini instanceof HTMLElement)) return "0px"
  const expanded = mini.hasAttribute("expanded") || mini.hasAttribute("active") || mini.classList.contains("active")
  if (!expanded) return "0px"
  const box = mini.getBoundingClientRect()
  if (box.height < 48 || box.bottom < window.innerHeight - 8) return "0px"
  return `${Math.round(box.height + 12)}px`
}

function clearSheetPosition() {
  const sheet = shadow.querySelector(".sheet")
  if (!(sheet instanceof HTMLElement)) return
  for (const property of ["position", "left", "right", "top", "bottom", "width", "max-height"]) sheet.style.removeProperty(property)
}

function flowSlot(): HTMLElement | null {
  const slot = document.querySelector("ytd-watch-flexy #primary-inner") ?? document.querySelector("#primary-inner")
  return slot instanceof HTMLElement ? slot : null
}

function flowBefore(flow: HTMLElement): ChildNode | null {
  const below = flow.querySelector("#below")
  if (below?.parentElement === flow) return below
  const player = flow.querySelector("#player, #movie_player")
  if (player?.parentElement === flow) return player.nextSibling
  return null
}

function clearGutter() {
  const shell = document.querySelector("ytd-app")
  if (!(shell instanceof HTMLElement)) return
  shell.style.removeProperty("box-sizing")
  shell.style.removeProperty("padding-right")
}

function alignSheet() {
  const sheet = shadow.querySelector(".sheet")
  if (!(sheet instanceof HTMLElement)) return
  if (reflowing(active) || active !== "player") {
    clearSheetPosition()
    return
  }
  const peek = shadow.querySelector(".peek")
  const player = document.getElementById("movie_player")
  if (!(peek instanceof HTMLElement) || !player) return
  const button = peek.getBoundingClientRect()
  const frame = player.getBoundingClientRect()
  const width = Math.max(220, Math.min(344, frame.width - 16))
  const maxHeight = Math.max(180, Math.min(680, button.top - frame.top - 12))
  let left = button.right - width
  const minLeft = frame.left + 8
  const maxLeft = Math.max(minLeft, frame.right - width - 8)
  left = Math.min(Math.max(left, minLeft), maxLeft)
  sheet.style.setProperty("position", "fixed", "important")
  sheet.style.setProperty("left", `${Math.round(left)}px`, "important")
  sheet.style.setProperty("right", "auto", "important")
  sheet.style.setProperty("top", "auto", "important")
  sheet.style.setProperty("bottom", `${Math.round(window.innerHeight - button.top)}px`, "important")
  sheet.style.setProperty("width", `${Math.round(width)}px`, "important")
  sheet.style.setProperty("max-height", `${Math.round(maxHeight)}px`, "important")
}

function holdChrome() {
  if (active !== "player") return
  const bar = document.querySelector("#movie_player .ytp-chrome-bottom")
  if (!(bar instanceof HTMLElement)) return
  bar.style.setProperty("opacity", "1", "important")
  bar.style.setProperty("pointer-events", "auto", "important")
}

function releaseChrome() {
  const bar = document.querySelector("#movie_player .ytp-chrome-bottom")
  if (!(bar instanceof HTMLElement)) return
  bar.style.removeProperty("opacity")
  bar.style.removeProperty("pointer-events")
}

function place() {
  if (placing) return
  placing = true
  const controls = playerSlot()
  const sidebar = sidebarSlot()
  const next = resolvePlacement(saved, {
    player: controls !== null,
    sidebar: sidebar !== null && sidebarOpen(sidebar),
    fullscreen: fullscreenPlayer(),
  })
  const flow = docked && next === "player" && !fullscreenPlayer() ? flowSlot() : null
  const parent = flow ?? (next === "player" ? controls : next === "sidebar" ? sidebar : document.documentElement)
  const before = flow ? flowBefore(flow) : null
  const parked = parent !== null && host.parentElement === parent && (before !== null ? host.nextSibling === before : next === "float" || parent.firstElementChild === host)
  active = next
  panel.setPlacement(saved, active)
  paintHost(active)
  clearGutter()
  if (!parked && parent) {
    if (next === "float" && !flow) {
      if (host.parentElement !== document.documentElement) document.documentElement.append(host)
    } else {
      parent.insertBefore(host, before ?? parent.firstChild)
    }
  }
  alignSheet()
  placing = false
}

let scheduled = 0
function schedule() {
  window.clearTimeout(scheduled)
  scheduled = window.setTimeout(() => {
    watchAnchors()
    place()
  }, 50)
}

const anchorObserver = new MutationObserver((records) => {
  if (records.every((record) => record.target === host || host.contains(record.target as Node))) return
  schedule()
})

function watchAnchors() {
  anchorObserver.disconnect()
  const targets = [document.getElementById("movie_player"), document.querySelector("ytd-watch-flexy"), document.body]
  const seen = new Set<Node>()
  for (const node of targets) {
    if (!(node instanceof HTMLElement) || seen.has(node)) continue
    seen.add(node)
    const attributes = node.id === "movie_player"
    anchorObserver.observe(node, {
      childList: true,
      subtree: attributes || node.matches("ytd-watch-flexy"),
      attributes,
      ...(attributes ? { attributeFilter: ["class"] } : {}),
    })
  }
}

document.addEventListener("yt-navigate-finish", () => {
  watchAnchors()
  schedule()
})
window.addEventListener("resize", schedule)
window.addEventListener("scroll", schedule, true)
document.addEventListener("fullscreenchange", schedule)

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !changes[PLACEMENT_KEY] || !isPlacement(changes[PLACEMENT_KEY].newValue)) return
  if (changes[PLACEMENT_KEY].newValue === saved) return
  saved = changes[PLACEMENT_KEY].newValue
  place()
})

watchAnchors()
place()
void chrome.storage.local.get(PLACEMENT_KEY).then((stored) => {
  if (isPlacement(stored[PLACEMENT_KEY])) saved = stored[PLACEMENT_KEY]
  watchAnchors()
  place()
})

function syncPlaying() {
  if (document.hidden) {
    host.removeAttribute("data-playing")
    return
  }
  const video = document.querySelector("#movie_player video") ?? document.querySelector("video")
  const playing = video instanceof HTMLVideoElement && !video.paused && !video.ended
  host.toggleAttribute("data-playing", playing)
}

for (const type of ["play", "pause", "playing", "ended", "emptied"]) {
  document.addEventListener(type, syncPlaying, true)
}
document.addEventListener("visibilitychange", syncPlaying)
document.addEventListener("yt-navigate-finish", syncPlaying)
window.setInterval(syncPlaying, 1000)
syncPlaying()

keepAlive()
void request({ type: "get-state" })
