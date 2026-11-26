export const DB_LIMIT = 15

export function centiDbToDb(centiDb: number): number {
  return centiDb / 100
}

export function clampDb(db: number): number {
  if (!Number.isFinite(db)) return 0
  return Math.min(DB_LIMIT, Math.max(-DB_LIMIT, db))
}

export function roundDb(db: number): number {
  return Math.round(clampDb(db) * 10) / 10
}

type CurvePoint = [number, number]

/** Log-frequency interpolation. Curve gains are centi-dB. Outside the first and last point, the end value is held. */
export function gainAt(curve: readonly CurvePoint[], frequency: number): number {
  const points = curve
    .filter((point) => Number.isFinite(point[0]) && point[0] > 0 && Number.isFinite(point[1]))
    .map((point) => ({ hz: point[0], db: clampDb(centiDbToDb(point[1])) }))
    .sort((a, b) => a.hz - b.hz)
  if (points.length === 0 || !Number.isFinite(frequency) || frequency <= 0) return 0
  if (frequency <= points[0].hz) return points[0].db
  const last = points[points.length - 1]
  if (frequency >= last.hz) return last.db
  let upper = 1
  while (points[upper].hz < frequency) upper += 1
  const low = points[upper - 1]
  const high = points[upper]
  if (high.hz === low.hz) return high.db
  const t = Math.log(frequency / low.hz) / Math.log(high.hz / low.hz)
  return low.db + t * (high.db - low.db)
}

export function levelsForBands(curve: readonly CurvePoint[], centres: readonly number[]): number[] {
  return centres.map((centre) => roundDb(gainAt(curve, centre)))
}
