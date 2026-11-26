import { EqualizerGraph } from "../../src/engine/graph"
import { defaultProfile, type Profile } from "../../src/engine/profile"
import { applyDiscover, DISCOVER_SOUNDS } from "../../src/engine/presets"
import { renderTone } from "../../src/engine/probe"
import { mountPanel } from "../../src/inject/panel"

type Check = { name: string; ok: boolean; detail: string }

function ratio(left: number, right: number): number {
  return right === 0 ? 0 : left / right
}

async function runChecks(): Promise<Check[]> {
  const checks: Check[] = []
  const base = defaultProfile()
  const quiet = 0.05
  const dry = await renderTone(base, 60, quiet)

  const bass = {
    ...base,
    isBassBoostEnabled: true,
    bassBoostValue: 100,
    bassFrequency: 250,
    bassMaxGain: 15,
  }
  const boosted = await renderTone(bass, 60, quiet)
  const bassRatio = ratio(boosted.rms, dry.rms)
  checks.push({
    name: "bass low-shelf raises a 60 Hz tone",
    ok: bassRatio > 2,
    detail: `rms ratio ${bassRatio.toFixed(2)}`,
  })

  const levels = base.eqBandLevels.slice()
  levels[5] = 12
  const eqOn = { ...base, isEqEnabled: true, eqBandLevels: levels }
  const eqOff = { ...base, isEqEnabled: false, eqBandLevels: levels }
  const flatOff = { ...base, isEqEnabled: false }
  const [onTone, bypassedTone, flatTone] = await Promise.all([
    renderTone(eqOn, 1000, quiet),
    renderTone(eqOff, 1000, quiet),
    renderTone(flatOff, 1000, quiet),
  ])
  const eqRatio = ratio(onTone.rms, bypassedTone.rms)
  const wireRatio = ratio(bypassedTone.rms, flatTone.rms)
  checks.push({
    name: "1 kHz band raises a 1 kHz tone",
    ok: eqRatio > 2,
    detail: `rms ratio ${eqRatio.toFixed(2)}`,
  })
  checks.push({
    name: "a bypassed EQ is a wire",
    ok: wireRatio > 0.95 && wireRatio < 1.05,
    detail: `bypassed / flat rms ${wireRatio.toFixed(3)}`,
  })

  const right = { ...base, isAudioBalanceEnabled: true, audioBalanceValue: 100, userLimiterActive: false }
  const centered = { ...base, isAudioBalanceEnabled: false, userLimiterActive: false }
  const [rightTone, centerTone] = await Promise.all([
    renderTone(right, 440, quiet),
    renderTone(centered, 440, quiet),
  ])
  checks.push({
    name: "full right ducks the left channel",
    ok: rightTone.rms < centerTone.rms * 0.2,
    detail: `right rms ${rightTone.rms.toFixed(4)} center rms ${centerTone.rms.toFixed(4)}`,
  })

  const open = { ...base, userLimiterActive: false }
  const limited = { ...base, userLimiterActive: true, limiterCeiling: -3.5 }
  const [openTone, limitedTone] = await Promise.all([
    renderTone(open, 440, 1),
    renderTone(limited, 440, 1),
  ])
  checks.push({
    name: "limiter trims a full-scale tone",
    ok: limitedTone.peak < openTone.peak * 0.9,
    detail: `limited peak ${limitedTone.peak.toFixed(3)} open peak ${openTone.peak.toFixed(3)}`,
  })

  const evening = DISCOVER_SOUNDS.find((sound) => sound.id === "evening-glow")
  if (!evening) throw new Error("missing evening glow")
  const shaped = applyDiscover(base, evening)
  const context = new AudioContext()
  const graph = new EqualizerGraph(context)
  graph.apply(shaped)
  const snapshot = graph.snapshot()
  checks.push({
    name: "evening glow lands on the ten bands",
    ok: snapshot.bands.length === 10 && snapshot.bands[0].gain === shaped.eqBandLevels[0] && snapshot.eqBypassed === false,
    detail: snapshot.bands.map((band) => band.gain.toFixed(1)).join(", "),
  })
  checks.push({
    name: "limiter threshold stays at the ceiling",
    ok: snapshot.limiterThreshold === -3.5 && snapshot.limiterRatio === 20 && snapshot.limiterBypassed === false,
    detail: `threshold ${snapshot.limiterThreshold} ratio ${snapshot.limiterRatio}`,
  })
  void context.close()
  return checks
}

function mountLivePanel() {
  const host = document.createElement("div")
  host.style.width = "max-content"
  document.querySelector("#mount")?.append(host)
  const shadow = host.attachShadow({ mode: "open" })
  const live = document.querySelector("#live")
  let context: AudioContext | null = null
  let graph: EqualizerGraph | null = null
  mountPanel(shadow, DISCOVER_SOUNDS, {
    onEnable() {},
    onDisable() {},
    onProfile(profile: Profile) {
      context ??= new AudioContext()
      graph ??= new EqualizerGraph(context)
      graph.apply(profile)
      if (live) live.textContent = JSON.stringify(graph.snapshot())
    },
  })
  const pill = shadow.querySelector("button")
  pill?.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, composed: true }))
}

const summary = document.querySelector("#summary")
const log = document.querySelector("#log")

runChecks()
  .then((checks) => {
    const failed = checks.filter((check) => !check.ok)
    if (summary) summary.textContent = failed.length === 0 ? "Pass" : `${failed.length} failed`
    if (log) {
      log.textContent = checks.map((check) => `${check.ok ? "ok" : "FAIL"}  ${check.name}  ${check.detail}`).join("\n")
    }
    document.body.dataset.result = failed.length === 0 ? "pass" : "fail"
  })
  .catch((error: unknown) => {
    if (summary) summary.textContent = "Failed to run"
    if (log) log.textContent = error instanceof Error ? error.stack ?? error.message : String(error)
    document.body.dataset.result = "fail"
  })

mountLivePanel()
