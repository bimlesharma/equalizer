import { EqualizerGraph } from "../engine/graph"
import { sanitizeProfile, type Profile } from "../engine/profile"
import type { OffscreenRequest } from "../protocol"

let context: AudioContext | null = null
let graph: EqualizerGraph | null = null
let stream: MediaStream | null = null

function stopStream() {
  stream?.getTracks().forEach((track) => track.stop())
  stream = null
  graph?.release()
  graph = null
  const closing = context
  context = null
  return closing?.close() ?? Promise.resolve()
}

async function start(streamId: string, profile: Profile) {
  await stopStream()
  const audio = new AudioContext()
  context = audio
  const next = new EqualizerGraph(audio)
  graph = next
  next.apply(profile)
  const captured = await navigator.mediaDevices.getUserMedia({
    audio: {
      mandatory: {
        chromeMediaSource: "tab",
        chromeMediaSourceId: streamId,
      },
    },
    video: false,
  } as MediaStreamConstraints)
  stream = captured
  next.connectInput(audio.createMediaStreamSource(captured))
  if (audio.state === "suspended") await audio.resume()
}

chrome.runtime.onMessage.addListener((message: OffscreenRequest, _sender, sendResponse) => {
  if (!message || message.target !== "offscreen") return false
  const finish = (error?: unknown) => {
    sendResponse(error ? { ok: false, error: error instanceof Error ? error.message : String(error) } : { ok: true })
  }
  if (message.type === "ping") {
    finish()
    return false
  }
  if (message.type === "stop") {
    void stopStream().then(
      () => finish(),
      (error) => finish(error),
    )
    return true
  }
  if (message.type === "apply") {
    try {
      graph?.apply(sanitizeProfile(message.profile))
      finish()
    } catch (error) {
      finish(error)
    }
    return false
  }
  if (message.type === "start") {
    void start(message.streamId, sanitizeProfile(message.profile)).then(
      () => finish(),
      async (error) => {
        await stopStream()
        finish(error)
      },
    )
    return true
  }
  return false
})
