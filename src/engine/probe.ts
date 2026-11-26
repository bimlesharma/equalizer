import { EqualizerGraph } from "./graph"
import type { Profile } from "./profile"

export type ToneStats = {
  rms: number
  peak: number
}

/** Render one second and measure the steady-state tail, after the 20 ms bypass ramp. */
export async function renderTone(profile: Profile, frequency: number, inputGain = 1): Promise<ToneStats> {
  const rate = 44100
  const context = new OfflineAudioContext(2, rate, rate)
  const graph = new EqualizerGraph(context)
  graph.apply(profile)
  const oscillator = context.createOscillator()
  oscillator.type = "sine"
  oscillator.frequency.value = frequency
  const gain = context.createGain()
  gain.gain.value = inputGain
  oscillator.connect(gain)
  graph.connectInput(gain)
  oscillator.start(0)
  const buffer = await context.startRendering()
  const data = buffer.getChannelData(0)
  const start = Math.floor(rate * 0.25)
  let sum = 0
  let peak = 0
  for (let i = start; i < data.length; i++) {
    const sample = data[i]
    sum += sample * sample
    const abs = Math.abs(sample)
    if (abs > peak) peak = abs
  }
  return {
    rms: Math.sqrt(sum / (data.length - start)),
    peak,
  }
}
