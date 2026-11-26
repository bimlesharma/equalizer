import { TEN_BAND_CENTRES } from "./frequencies"

export const REVERB_PRESETS = ["OFF", "ROOM", "STUDIO", "HALL", "CONCERT", "PLATE", "ARENA"] as const

export type ReverbPreset = (typeof REVERB_PRESETS)[number]

/** Sound fields from flux_profile, without Android device ids, plus the bass and loudness ranges the graph needs. */
export type Profile = {
  isEqEnabled: boolean
  eqBandLevels: number[]
  bandCount: number
  presetId: string | null
  isCustomSelected: boolean
  isBassBoostEnabled: boolean
  bassBoostValue: number
  bassFrequency: number
  bassMaxGain: number
  isLoudnessEnabled: boolean
  loudnessValue: number
  loudnessMaxGain: number
  isVirtualizerEnabled: boolean
  virtualizerValue: number
  isAudioBalanceEnabled: boolean
  audioBalanceValue: number
  parametricEqEnabled: boolean
  compressorActive: boolean
  compressorStrength: number
  noiseGateEnabled: boolean
  userLimiterActive: boolean
  limiterStrength: number
  limiterCeiling: number
  peqEnabled: boolean
  peqState: string | null
  reverbPreset: ReverbPreset
}

export function defaultProfile(): Profile {
  return {
    isEqEnabled: false,
    eqBandLevels: TEN_BAND_CENTRES.map(() => 0),
    bandCount: 10,
    presetId: null,
    isCustomSelected: true,
    isBassBoostEnabled: false,
    bassBoostValue: 0,
    bassFrequency: 80,
    bassMaxGain: 15,
    isLoudnessEnabled: false,
    loudnessValue: 0,
    loudnessMaxGain: 20,
    isVirtualizerEnabled: false,
    virtualizerValue: 0,
    isAudioBalanceEnabled: false,
    audioBalanceValue: 0,
    parametricEqEnabled: false,
    compressorActive: false,
    compressorStrength: 50,
    noiseGateEnabled: false,
    userLimiterActive: true,
    limiterStrength: 50,
    limiterCeiling: -3.5,
    peqEnabled: false,
    peqState: null,
    reverbPreset: "OFF",
  }
}

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

function booleanField(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback
}

export function sanitizeProfile(input: unknown): Profile {
  const base = defaultProfile()
  if (!input || typeof input !== "object") return base
  const raw = input as Record<string, unknown>
  const levels = Array.isArray(raw.eqBandLevels) ? raw.eqBandLevels : null
  const eqBandLevels =
    levels && levels.length === base.eqBandLevels.length
      ? levels.map((level) => clamp(Number(level), -15, 15, 0))
      : base.eqBandLevels
  const presetId = typeof raw.presetId === "string" && raw.presetId.length > 0 && raw.presetId.length <= 80
    ? raw.presetId
    : null
  const reverb = typeof raw.reverbPreset === "string" && REVERB_PRESETS.includes(raw.reverbPreset as ReverbPreset)
    ? (raw.reverbPreset as ReverbPreset)
    : base.reverbPreset
  const peqState = typeof raw.peqState === "string" && raw.peqState.length <= 20000 ? raw.peqState : null
  return {
    isEqEnabled: booleanField(raw.isEqEnabled, base.isEqEnabled),
    eqBandLevels,
    bandCount: 10,
    presetId,
    isCustomSelected: booleanField(raw.isCustomSelected, base.isCustomSelected),
    isBassBoostEnabled: booleanField(raw.isBassBoostEnabled, base.isBassBoostEnabled),
    bassBoostValue: clamp(Number(raw.bassBoostValue), 0, 100, base.bassBoostValue),
    bassFrequency: clamp(Number(raw.bassFrequency), 10, 250, base.bassFrequency),
    bassMaxGain: clamp(Number(raw.bassMaxGain), 5, 40, base.bassMaxGain),
    isLoudnessEnabled: booleanField(raw.isLoudnessEnabled, base.isLoudnessEnabled),
    loudnessValue: clamp(Number(raw.loudnessValue), 0, 100, base.loudnessValue),
    loudnessMaxGain: clamp(Number(raw.loudnessMaxGain), 5, 40, base.loudnessMaxGain),
    isVirtualizerEnabled: booleanField(raw.isVirtualizerEnabled, base.isVirtualizerEnabled),
    virtualizerValue: clamp(Number(raw.virtualizerValue), 0, 100, base.virtualizerValue),
    isAudioBalanceEnabled: booleanField(raw.isAudioBalanceEnabled, base.isAudioBalanceEnabled),
    audioBalanceValue: clamp(Number(raw.audioBalanceValue), -100, 100, base.audioBalanceValue),
    parametricEqEnabled: booleanField(raw.parametricEqEnabled, base.parametricEqEnabled),
    compressorActive: booleanField(raw.compressorActive, base.compressorActive),
    compressorStrength: clamp(Number(raw.compressorStrength), 0, 100, base.compressorStrength),
    noiseGateEnabled: booleanField(raw.noiseGateEnabled, base.noiseGateEnabled),
    userLimiterActive: booleanField(raw.userLimiterActive, base.userLimiterActive),
    limiterStrength: clamp(Number(raw.limiterStrength), 0, 100, base.limiterStrength),
    limiterCeiling: clamp(Number(raw.limiterCeiling), -10, 0, base.limiterCeiling),
    peqEnabled: booleanField(raw.peqEnabled, base.peqEnabled),
    peqState,
    reverbPreset: reverb,
  }
}

export function bassGainDb(strength: number, maxGain: number): number {
  return (clamp(strength, 0, 100, 0) / 100) * clamp(maxGain, 5, 40, 15)
}

export function loudnessGainDb(strength: number, maxGain: number): number {
  return (clamp(strength, 0, 100, 0) / 100) * clamp(maxGain, 5, 40, 20)
}

/** -100 is full left, +100 is full right, 0 leaves both channels at unity. */
export function balanceGains(value: number): { left: number; right: number } {
  const t = clamp(value, -100, 100, 0) / 100
  return {
    left: t > 0 ? 1 - t : 1,
    right: t < 0 ? 1 + t : 1,
  }
}

export function dbToLinear(db: number): number {
  return 10 ** (db / 20)
}
