/** 31 ISO centres from examples/flux-equalizer/raw/assets/autoeq/headphones.json. */
export const ISO_CENTRES = [
  20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000,
  1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000,
] as const

/** Octave-spaced 10-band subset of ISO_CENTRES. Skips 20 Hz and 20 kHz, which make poor peaking centres. */
export const TEN_BAND_CENTRES = [31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const

export function bandFrequencies(count: number): number[] {
  if (count === 10) return [...TEN_BAND_CENTRES]
  if (count === 31) return [...ISO_CENTRES]
  if (count < 2 || count > ISO_CENTRES.length) {
    throw new Error(`Band count ${count} is outside 2..${ISO_CENTRES.length}`)
  }
  const last = ISO_CENTRES.length - 1
  const picked: number[] = []
  for (let i = 0; i < count; i++) {
    const index = Math.round((i * last) / (count - 1))
    const centre = ISO_CENTRES[index]
    if (picked[picked.length - 1] !== centre) picked.push(centre)
  }
  return picked
}

export function formatFrequency(hz: number): string {
  if (hz >= 1000) {
    const kilo = hz / 1000
    return Number.isInteger(kilo) ? `${kilo}k` : `${kilo.toFixed(1)}k`
  }
  return Number.isInteger(hz) ? String(hz) : hz.toFixed(1)
}
