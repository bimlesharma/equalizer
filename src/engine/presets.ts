import sounds from "./sounds.json" with { type: "json" }
import { levelsForBands } from "./curve"
import { TEN_BAND_CENTRES } from "./frequencies"
import { type Profile, sanitizeProfile } from "./profile"

export type DiscoverSound = {
  id: string
  name: string
  desc: string
  tags: string[]
  curve: [number, number][]
  bass?: number
  loud?: number
  virt?: number
}

export const DISCOVER_SOUNDS: DiscoverSound[] = sounds as DiscoverSound[]

export function findSound(id: string | null): DiscoverSound | null {
  if (!id) return null
  return DISCOVER_SOUNDS.find((sound) => sound.id === id) ?? null
}

/** Replace the graphic curve, bass, and loudness with a Discover sound. Virtualizer stays off until that stage exists. */
export function applyDiscover(profile: Profile, sound: DiscoverSound): Profile {
  const next = sanitizeProfile(profile)
  next.isEqEnabled = true
  next.eqBandLevels = levelsForBands(sound.curve, TEN_BAND_CENTRES)
  next.bandCount = next.eqBandLevels.length
  next.presetId = sound.id
  next.isCustomSelected = false
  next.bassBoostValue = sound.bass ?? 0
  next.isBassBoostEnabled = (sound.bass ?? 0) > 0
  next.loudnessValue = sound.loud ?? 0
  next.isLoudnessEnabled = (sound.loud ?? 0) > 0
  next.virtualizerValue = 0
  next.isVirtualizerEnabled = false
  return next
}

export function markCustom(profile: Profile): Profile {
  return { ...profile, isCustomSelected: true }
}
