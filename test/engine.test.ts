import assert from "node:assert/strict"
import { test } from "node:test"
import { centiDbToDb, clampDb, gainAt, levelsForBands } from "../src/engine/curve"
import { bandFrequencies, ISO_CENTRES, TEN_BAND_CENTRES } from "../src/engine/frequencies"
import { applyDiscover, DISCOVER_SOUNDS } from "../src/engine/presets"
import {
  balanceGains,
  bassGainDb,
  defaultProfile,
  loudnessGainDb,
  sanitizeProfile,
} from "../src/engine/profile"
import manifest from "../src/manifest.json" with { type: "json" }
import { resolvePlacement } from "../src/inject/placement"

test("ten-band centres are an octave subset of the ISO list", () => {
  assert.deepEqual(bandFrequencies(10), [...TEN_BAND_CENTRES])
  for (const centre of TEN_BAND_CENTRES) assert.ok(ISO_CENTRES.includes(centre))
  assert.equal(bandFrequencies(31).length, 31)
})

test("discover curves are centi-dB inside the ±15 dB slider range", () => {
  assert.equal(DISCOVER_SOUNDS.length, 24)
  assert.equal(DISCOVER_SOUNDS[0].id, "evening-glow")
  assert.equal(DISCOVER_SOUNDS[23].id, "max-loud")
  for (const sound of DISCOVER_SOUNDS) {
    for (const [hz, centi] of sound.curve) {
      assert.ok(hz > 0)
      const db = centiDbToDb(centi)
      assert.ok(Math.abs(db) <= 15, `${sound.id} ${hz} Hz is ${db} dB`)
      assert.equal(clampDb(db), db)
    }
  }
})

test("evening glow holds the end points and studio flat stays near zero", () => {
  const evening = DISCOVER_SOUNDS[0]
  assert.equal(centiDbToDb(300), 3)
  assert.equal(centiDbToDb(-150), -1.5)
  assert.equal(gainAt(evening.curve, 31.5), 3)
  assert.equal(gainAt(evening.curve, 16000), -2)
  const flat = DISCOVER_SOUNDS.find((sound) => sound.id === "studio-flat")
  assert.ok(flat)
  const levels = levelsForBands(flat.curve, TEN_BAND_CENTRES)
  assert.equal(levels.length, 10)
  assert.equal(levels[8], 0)
  assert.equal(levels[9], 1)
  assert.equal(gainAt([[100, 2000]], 100), 15)
})

test("a discover sound replaces the curve, bass, and loudness", () => {
  const club = DISCOVER_SOUNDS.find((sound) => sound.id === "club-floor")
  const hall = DISCOVER_SOUNDS.find((sound) => sound.id === "concert-hall")
  const flat = DISCOVER_SOUNDS.find((sound) => sound.id === "studio-flat")
  assert.ok(club && hall && flat)
  const clubProfile = applyDiscover(defaultProfile(), club)
  assert.equal(clubProfile.isEqEnabled, true)
  assert.equal(clubProfile.isCustomSelected, false)
  assert.equal(clubProfile.bassBoostValue, 55)
  assert.equal(clubProfile.isBassBoostEnabled, true)
  assert.equal(clubProfile.loudnessValue, 20)
  assert.equal(clubProfile.isLoudnessEnabled, true)
  assert.equal(clubProfile.isVirtualizerEnabled, false)
  const hallProfile = applyDiscover(defaultProfile(), hall)
  assert.equal(hallProfile.virtualizerValue, 0)
  assert.equal(hallProfile.isVirtualizerEnabled, false)
  assert.equal(hallProfile.isBassBoostEnabled, false)
  const flatProfile = applyDiscover(defaultProfile(), flat)
  assert.equal(flatProfile.isBassBoostEnabled, false)
  assert.equal(flatProfile.isLoudnessEnabled, false)
})

test("profile limits match the slider ranges", () => {
  const profile = sanitizeProfile({
    eqBandLevels: [40, -40, 0, 0, 0, 0, 0, 0, 0, 0],
    bassFrequency: 1,
    bassMaxGain: 100,
    loudnessMaxGain: 1,
    audioBalanceValue: 250,
    limiterCeiling: -30,
    reverbPreset: "HALL",
    presetId: "evening-glow",
    peqState: "x".repeat(20001),
  })
  assert.equal(profile.eqBandLevels[0], 15)
  assert.equal(profile.eqBandLevels[1], -15)
  assert.equal(profile.bassFrequency, 10)
  assert.equal(profile.bassMaxGain, 40)
  assert.equal(profile.loudnessMaxGain, 5)
  assert.equal(profile.audioBalanceValue, 100)
  assert.equal(profile.limiterCeiling, -10)
  assert.equal(profile.reverbPreset, "HALL")
  assert.equal(profile.presetId, "evening-glow")
  assert.equal(profile.peqState, null)
  assert.equal(profile.bandCount, 10)
  assert.deepEqual(sanitizeProfile({ eqBandLevels: [1, 2] }).eqBandLevels, defaultProfile().eqBandLevels)
  assert.deepEqual(sanitizeProfile(null), defaultProfile())
})

test("bass, loudness, and balance math", () => {
  assert.equal(bassGainDb(50, 15), 7.5)
  assert.equal(loudnessGainDb(100, 20), 20)
  assert.equal(loudnessGainDb(60, 20), 12)
  assert.deepEqual(balanceGains(0), { left: 1, right: 1 })
  assert.deepEqual(balanceGains(100), { left: 0, right: 1 })
  assert.deepEqual(balanceGains(-100), { left: 1, right: 0 })
  assert.deepEqual(balanceGains(50), { left: 0.5, right: 1 })
})

test("placement falls back when the player or sidebar is missing", () => {
  const open = { player: true, sidebar: true, fullscreen: false }
  assert.equal(resolvePlacement("player", open), "player")
  assert.equal(resolvePlacement("sidebar", open), "sidebar")
  assert.equal(resolvePlacement("float", open), "float")
  assert.equal(resolvePlacement("player", { player: false, sidebar: true, fullscreen: false }), "float")
  assert.equal(resolvePlacement("sidebar", { player: true, sidebar: false, fullscreen: false }), "player")
  assert.equal(resolvePlacement("sidebar", { player: true, sidebar: true, fullscreen: true }), "player")
  assert.equal(resolvePlacement("sidebar", { player: false, sidebar: false, fullscreen: true }), "float")
  assert.equal(resolvePlacement("float", { player: false, sidebar: false, fullscreen: false }), "float")
})

test("the extension is YouTube only", () => {
  assert.deepEqual(manifest.content_scripts[0].matches, ["https://www.youtube.com/*"])
  assert.equal(manifest.content_scripts[0].all_frames, false)
  assert.deepEqual(manifest.host_permissions, ["https://www.youtube.com/*"])
  assert.deepEqual(manifest.permissions, ["activeTab", "tabCapture", "offscreen", "storage"])
  assert.equal(manifest.background.service_worker, "background.js")
  const text = JSON.stringify(manifest)
  assert.equal(text.includes("spotify"), false)
  assert.equal(text.includes("music.youtube"), false)
  assert.equal(text.includes("side_panel"), false)
})
