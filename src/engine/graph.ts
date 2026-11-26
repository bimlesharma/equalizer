import { TEN_BAND_CENTRES } from "./frequencies"
import {
  balanceGains,
  bassGainDb,
  dbToLinear,
  loudnessGainDb,
  type Profile,
  sanitizeProfile,
} from "./profile"

const RAMP_SECONDS = 0.02
const PEAKING_Q = Math.SQRT2
const LIMITER_RATIO = 20
const LIMITER_ATTACK = 0.003
const LIMITER_RELEASE = 0.07

export type GraphSnapshot = {
  eqBypassed: boolean
  bands: { frequency: number; gain: number }[]
  bassBypassed: boolean
  bassFrequency: number
  bassGain: number
  loudnessBypassed: boolean
  loudnessGain: number
  balanceBypassed: boolean
  balanceLeft: number
  balanceRight: number
  limiterBypassed: boolean
  limiterThreshold: number
  limiterRatio: number
}

class BypassStage {
  readonly input: GainNode
  readonly output: GainNode
  readonly dry: GainNode
  readonly wet: GainNode
  bypassed = true

  constructor(context: BaseAudioContext) {
    this.input = context.createGain()
    this.output = context.createGain()
    this.dry = context.createGain()
    this.wet = context.createGain()
    this.dry.gain.value = 1
    this.wet.gain.value = 0
    this.input.connect(this.dry)
    this.dry.connect(this.output)
    this.wet.connect(this.output)
  }

  setBypassed(bypassed: boolean, context: BaseAudioContext) {
    this.bypassed = bypassed
    const now = context.currentTime
    rampGain(this.dry.gain, bypassed ? 1 : 0, now)
    rampGain(this.wet.gain, bypassed ? 0 : 1, now)
  }
}

function rampGain(param: AudioParam, value: number, now: number) {
  param.cancelScheduledValues(now)
  param.setValueAtTime(param.value, now)
  param.linearRampToValueAtTime(value, now + RAMP_SECONDS)
}

function setNow(param: AudioParam, value: number) {
  param.cancelScheduledValues(0)
  param.value = value
}

/**
 * Bass → graphic EQ → loudness → balance → limiter.
 * A bypassed stage is a dry gain of 1 summed with a wet gain of 0, so the effect is not in the audible path.
 */
export class EqualizerGraph {
  readonly bass: BypassStage
  readonly eq: BypassStage
  readonly loudness: BypassStage
  readonly balance: BypassStage
  readonly limiter: BypassStage
  private readonly lowshelf: BiquadFilterNode
  private readonly bands: BiquadFilterNode[]
  private readonly loudnessGain: GainNode
  private readonly loudnessCompressor: DynamicsCompressorNode
  private readonly left: GainNode
  private readonly right: GainNode
  private readonly limiterCompressor: DynamicsCompressorNode
  private source: AudioNode | null = null

  constructor(private readonly context: BaseAudioContext) {
    this.bass = new BypassStage(context)
    this.eq = new BypassStage(context)
    this.loudness = new BypassStage(context)
    this.balance = new BypassStage(context)
    this.limiter = new BypassStage(context)

    this.lowshelf = context.createBiquadFilter()
    this.lowshelf.type = "lowshelf"
    this.lowshelf.frequency.value = 80
    this.lowshelf.gain.value = 0
    this.bass.input.connect(this.lowshelf)
    this.lowshelf.connect(this.bass.wet)

    this.bands = TEN_BAND_CENTRES.map((frequency) => {
      const filter = context.createBiquadFilter()
      filter.type = "peaking"
      filter.frequency.value = frequency
      filter.Q.value = PEAKING_Q
      filter.gain.value = 0
      return filter
    })
    let previous: AudioNode = this.eq.input
    for (const filter of this.bands) {
      previous.connect(filter)
      previous = filter
    }
    previous.connect(this.eq.wet)

    this.loudnessGain = context.createGain()
    this.loudnessCompressor = context.createDynamicsCompressor()
    this.loudnessCompressor.threshold.value = -24
    this.loudnessCompressor.knee.value = 12
    this.loudnessCompressor.ratio.value = 2
    this.loudnessCompressor.attack.value = 0.01
    this.loudnessCompressor.release.value = 0.15
    this.loudness.input.connect(this.loudnessGain)
    this.loudnessGain.connect(this.loudnessCompressor)
    this.loudnessCompressor.connect(this.loudness.wet)

    const splitter = context.createChannelSplitter(2)
    const merger = context.createChannelMerger(2)
    this.left = context.createGain()
    this.right = context.createGain()
    this.left.gain.value = 1
    this.right.gain.value = 1
    this.balance.input.connect(splitter)
    splitter.connect(this.left, 0)
    splitter.connect(this.right, 1)
    this.left.connect(merger, 0, 0)
    this.right.connect(merger, 0, 1)
    merger.connect(this.balance.wet)

    this.limiterCompressor = context.createDynamicsCompressor()
    this.limiterCompressor.threshold.value = -3.5
    this.limiterCompressor.knee.value = 0
    this.limiterCompressor.ratio.value = LIMITER_RATIO
    this.limiterCompressor.attack.value = LIMITER_ATTACK
    this.limiterCompressor.release.value = LIMITER_RELEASE
    this.limiter.input.connect(this.limiterCompressor)
    this.limiterCompressor.connect(this.limiter.wet)

    this.bass.output.connect(this.eq.input)
    this.eq.output.connect(this.loudness.input)
    this.loudness.output.connect(this.balance.input)
    this.balance.output.connect(this.limiter.input)
    this.limiter.output.connect(context.destination)
  }

  connectInput(node: AudioNode) {
    if (this.source) {
      try {
        this.source.disconnect(this.bass.input)
      } catch {
        // The previous source may already have been disconnected.
      }
    }
    this.source = node
    node.connect(this.bass.input)
  }

  apply(input: Profile) {
    const profile = sanitizeProfile(input)
    this.bass.setBypassed(!profile.isBassBoostEnabled, this.context)
    setNow(this.lowshelf.frequency, profile.bassFrequency)
    setNow(this.lowshelf.gain, bassGainDb(profile.bassBoostValue, profile.bassMaxGain))

    this.eq.setBypassed(!profile.isEqEnabled, this.context)
    this.bands.forEach((filter, index) => {
      setNow(filter.gain, profile.eqBandLevels[index] ?? 0)
    })

    this.loudness.setBypassed(!profile.isLoudnessEnabled, this.context)
    const loudDb = loudnessGainDb(profile.loudnessValue, profile.loudnessMaxGain)
    setNow(this.loudnessGain.gain, dbToLinear(loudDb))
    setNow(this.loudnessCompressor.ratio, 2 + (profile.loudnessValue / 100) * 2)

    this.balance.setBypassed(!profile.isAudioBalanceEnabled, this.context)
    const balance = balanceGains(profile.audioBalanceValue)
    setNow(this.left.gain, balance.left)
    setNow(this.right.gain, balance.right)

    this.limiter.setBypassed(!profile.userLimiterActive, this.context)
    setNow(this.limiterCompressor.threshold, profile.limiterCeiling)
    setNow(this.limiterCompressor.ratio, LIMITER_RATIO)
  }

  snapshot(): GraphSnapshot {
    return {
      eqBypassed: this.eq.bypassed,
      bands: this.bands.map((filter) => ({
        frequency: filter.frequency.value,
        gain: filter.gain.value,
      })),
      bassBypassed: this.bass.bypassed,
      bassFrequency: this.lowshelf.frequency.value,
      bassGain: this.lowshelf.gain.value,
      loudnessBypassed: this.loudness.bypassed,
      loudnessGain: this.loudnessGain.gain.value,
      balanceBypassed: this.balance.bypassed,
      balanceLeft: this.left.gain.value,
      balanceRight: this.right.gain.value,
      limiterBypassed: this.limiter.bypassed,
      limiterThreshold: this.limiterCompressor.threshold.value,
      limiterRatio: this.limiterCompressor.ratio.value,
    }
  }

  release() {
    if (this.source) {
      try {
        this.source.disconnect()
      } catch {
        // Already disconnected.
      }
      this.source = null
    }
    try {
      this.limiter.output.disconnect()
    } catch {
      // Already disconnected from the destination.
    }
  }
}
