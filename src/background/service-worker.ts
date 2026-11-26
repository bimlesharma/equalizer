import { sanitizeProfile, type Profile } from "../engine/profile"
import type { OffscreenRequest, PanelPush, PublicState, WorkerRequest, WorkerResponse } from "../protocol"

const PROFILE_KEY = "profile"
const CAPTURE_KEY = "capturingTabId"
const YOUTUBE_PREFIX = "https://www.youtube.com/"
const GESTURE_HINT = "Click the Equalizer icon in the Chrome toolbar to turn it on for this tab. Pin it from the puzzle-piece menu if the icon is hidden."

let capturingTabId: number | null = null
let lastError: string | null = null
let hydrated = false
let warming: Promise<void> | null = null
let queue: Promise<unknown> = Promise.resolve()
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task)
  queue = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

async function hydrate() {
  if (hydrated) return
  const stored = await chrome.storage.session.get(CAPTURE_KEY)
  capturingTabId = typeof stored[CAPTURE_KEY] === "number" ? stored[CAPTURE_KEY] : null
  hydrated = true
  if (capturingTabId !== null && !(await offscreenAlive())) {
    capturingTabId = null
    await chrome.storage.session.remove(CAPTURE_KEY)
  }
}

async function offscreenAlive(): Promise<boolean> {
  const contexts = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] })
  return contexts.length > 0
}

async function loadProfile(): Promise<Profile> {
  const stored = await chrome.storage.local.get(PROFILE_KEY)
  return sanitizeProfile(stored[PROFILE_KEY])
}

function persistProfile(profile: Profile) {
  return chrome.storage.local.set({ [PROFILE_KEY]: profile })
}

async function rememberCapture(tabId: number | null) {
  capturingTabId = tabId
  if (tabId === null) await chrome.storage.session.remove(CAPTURE_KEY)
  else await chrome.storage.session.set({ [CAPTURE_KEY]: tabId })
}

async function state(): Promise<PublicState> {
  await hydrate()
  return {
    capturingTabId,
    profile: await loadProfile(),
    error: lastError,
  }
}

function responseFor(snapshot: PublicState, tabId: number | null, ok: boolean, error?: string | null): WorkerResponse {
  return {
    ok,
    state: snapshot,
    activeHere: tabId !== null && snapshot.capturingTabId === tabId,
    error: error ?? undefined,
  }
}

async function publish() {
  const snapshot = await state()
  const tabs = await chrome.tabs.query({ url: `${YOUTUBE_PREFIX}*` })
  await Promise.all(
    tabs.map(async (tab) => {
      if (tab.id === undefined) return
      const message: PanelPush = {
        target: "panel",
        type: "state",
        state: snapshot,
        activeHere: snapshot.capturingTabId === tab.id,
      }
      try {
        await chrome.tabs.sendMessage(tab.id, message)
      } catch {
        // The tab has no panel yet.
      }
    }),
  )
}

async function sendOffscreen(message: OffscreenRequest): Promise<{ ok: boolean; error?: string }> {
  const response: unknown = await chrome.runtime.sendMessage(message)
  if (response && typeof response === "object" && "ok" in response) {
    return response as { ok: boolean; error?: string }
  }
  return { ok: false, error: "The audio page did not answer." }
}

function warmOffscreen(): Promise<void> {
  if (!warming) {
    warming = ensureOffscreen().catch((error: unknown) => {
      warming = null
      throw error
    })
  }
  return warming
}

async function readyOffscreen(): Promise<void> {
  if (!(await offscreenAlive())) warming = null
  await warmOffscreen()
}

async function ensureOffscreen() {
  if (!(await offscreenAlive())) {
    await chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: ["USER_MEDIA"],
      justification: "Play the equalized YouTube tab while the page stays open",
    })
  }
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      const response = await sendOffscreen({ target: "offscreen", type: "ping" })
      if (response.ok) return
    } catch {
      // The offscreen document is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error("The audio page did not start.")
}

async function stopCapture() {
  await hydrate()
  if (await offscreenAlive()) {
    try {
      await sendOffscreen({ target: "offscreen", type: "stop" })
    } catch {
      warming = null
      try {
        await chrome.offscreen.closeDocument()
      } catch {
        // Already closed.
      }
    }
  }
  await rememberCapture(null)
}

function requestStreamId(tabId: number): Promise<string> {
  // The callback form is what Chrome checks against the toolbar click. The promise
  // form can run after that click's gesture is already gone.
  const pending = new Promise<string>((resolve, reject) => {
    chrome.tabCapture.getMediaStreamId({ targetTabId: tabId }, (streamId) => {
      const message = chrome.runtime.lastError?.message
      if (message || !streamId) reject(new Error(message || "Tab capture failed."))
      else resolve(streamId)
    })
  })
  // Callers await this later. Attach a handler now so a fast rejection is not uncaught.
  pending.catch(() => undefined)
  return pending
}

async function startCapture(tabId: number, streamIdPromise?: Promise<string>): Promise<void> {
  await hydrate()
  const profile = await loadProfile()
  const streamId = await (streamIdPromise ?? requestStreamId(tabId))
  await readyOffscreen()
  const started = await sendOffscreen({ target: "offscreen", type: "start", streamId, profile })
  if (!started.ok) throw new Error(started.error ?? "Tab capture failed.")
  lastError = null
  await rememberCapture(tabId)
  await setBadge(tabId, "")
}

function failureText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  if (/cannot be captured|chrome pages|restricted url/i.test(message)) {
    return "Equalizer works on YouTube. Open a video, then click the toolbar icon."
  }
  if (/has not been invoked|activeTab permission/i.test(message)) return GESTURE_HINT
  return message
}

async function setBadge(tabId: number | null, text: string) {
  if (tabId === null) return
  try {
    await chrome.action.setBadgeText({ tabId, text })
    if (text) await chrome.action.setBadgeBackgroundColor({ tabId, color: "#ff0033" })
  } catch {
    // The tab can close before the badge update.
  }
}

async function enable(tabId: number, streamIdPromise?: Promise<string>): Promise<WorkerResponse> {
  try {
    await hydrate()
    if (capturingTabId !== tabId) {
      if (capturingTabId !== null) await stopCapture()
      await startCapture(tabId, streamIdPromise)
    } else if (streamIdPromise) {
      await streamIdPromise.catch(() => undefined)
    }
    lastError = null
  } catch (error) {
    lastError = failureText(error)
    await setBadge(tabId, lastError === GESTURE_HINT ? "!" : "")
    await stopCapture()
  }
  const snapshot = await state()
  await publish()
  return responseFor(snapshot, tabId, lastError === null, lastError)
}

async function disable(tabId: number | null): Promise<WorkerResponse> {
  await stopCapture()
  lastError = null
  await setBadge(tabId, "")
  const snapshot = await state()
  await publish()
  return responseFor(snapshot, tabId, true)
}

async function setProfile(input: unknown, tabId: number | null): Promise<WorkerResponse> {
  await hydrate()
  const profile = sanitizeProfile(input)
  await persistProfile(profile)
  if (capturingTabId !== null && (await offscreenAlive())) {
    try {
      await sendOffscreen({ target: "offscreen", type: "apply", profile })
    } catch (error) {
      lastError = failureText(error)
    }
  }
  const snapshot = await state()
  snapshot.profile = profile
  await publish()
  return responseFor(snapshot, tabId, lastError === null, lastError)
}

function youtubeTabId(sender: chrome.runtime.MessageSender): number | null {
  const id = sender.tab?.id
  const url = sender.tab?.url ?? ""
  if (id === undefined || !url.startsWith(YOUTUBE_PREFIX)) return null
  return id
}

chrome.runtime.onMessage.addListener((message: WorkerRequest, sender, sendResponse) => {
  if (!message || typeof message !== "object" || !("type" in message)) return false
  if ("target" in message && message.target !== undefined) return false
  const respond = (task: () => Promise<WorkerResponse>) => {
    enqueue(task).then(sendResponse)
    return true
  }
  const tabId = youtubeTabId(sender)
  if (message.type === "get-state") {
    return respond(async () => responseFor(await state(), tabId, true))
  }
  if (message.type === "enable") {
    if (tabId === null) {
      return respond(async () => responseFor(await state(), null, false, "Open a YouTube tab first."))
    }
    const streamIdPromise = requestStreamId(tabId)
    void warmOffscreen()
    return respond(() => enable(tabId, streamIdPromise))
  }
  if (message.type === "disable") return respond(() => disable(tabId))
  if (message.type === "set-profile") return respond(() => setProfile(message.profile, tabId))
  return false
})

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "equalizer") return
  port.onMessage.addListener(() => {
    void warmOffscreen()
  })
  void warmOffscreen()
})

chrome.action.onClicked.addListener((tab) => {
  const tabId = tab.id
  if (tabId === undefined) return
  const url = tab.url ?? tab.pendingUrl ?? ""
  // Chrome omits the URL for pages this extension cannot see, including chrome:// pages.
  // Those pages cannot be captured, so the click has to stay on a YouTube tab.
  if (!url.startsWith(YOUTUBE_PREFIX)) return
  // Ask for the stream id before any await. Chrome drops the click otherwise.
  const streamIdPromise = requestStreamId(tabId)
  void warmOffscreen()
  void enqueue(() => enableFromToolbar(tabId, url, streamIdPromise))
})

async function enableFromToolbar(tabId: number, url: string, streamIdPromise: Promise<string>): Promise<void> {
  await hydrate()
  if (!url) {
    const tabs = await chrome.tabs.query({ url: `${YOUTUBE_PREFIX}*` })
    if (!tabs.some((item) => item.id === tabId)) {
      await streamIdPromise.catch(() => undefined)
      return
    }
  }
  if (capturingTabId === tabId) {
    await streamIdPromise.catch(() => undefined)
    await disable(tabId)
    return
  }
  await enable(tabId, streamIdPromise)
}

chrome.tabs.onRemoved.addListener((tabId) => {
  void enqueue(async () => {
    await hydrate()
    if (capturingTabId === tabId) await disable(tabId)
  })
})

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (!tab.url || tab.url.startsWith(YOUTUBE_PREFIX)) return
  if (info.status !== "loading" && info.status !== "complete") return
  void enqueue(async () => {
    await hydrate()
    if (capturingTabId === tabId) await disable(tabId)
  })
})
