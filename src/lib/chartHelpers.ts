export interface YScale {
  min:  number  // axis min in seconds
  max:  number  // axis max in seconds
  step: number  // tick step in seconds
}

const STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 90, 120, 180, 300]

const r2 = (x: number) => Math.round(x * 100) / 100

// Compute min/max/nTicks for a given step, after floor/ceil snap and min-step adjustment.
function snap(rawBottom: number, rawTop: number, pb: number, step: number) {
  let min     = r2(Math.floor(rawBottom / step) * step)
  if (min > pb - step) min = r2(min - step)
  const max    = r2(Math.ceil(rawTop / step) * step)
  const nTicks = Math.round((max - min) / step) + 1
  return { min, max, nTicks }
}

// Y-axis scale so the PB line never looks like a boundary.
// Step chosen on the FINAL tick count (after floor/ceil + min-step adjustment) ≤ 6.
// When maxP === pb (single value or single period point = PB), rawTop is symmetric
// so the point sits in the middle rather than pinned to the top.
export function computeYScale(pb: number, maxP: number): YScale {
  const ecart     = Math.max(maxP - pb, pb * 0.03)
  const rawBottom = pb - ecart / 3
  const rawTop    = maxP === pb ? pb + ecart / 3 : maxP + ecart * 0.1
  const step      = STEPS.find(s => snap(rawBottom, rawTop, pb, s).nTicks <= 6) ?? 300
  const { min, max } = snap(rawBottom, rawTop, pb, step)
  return { min, max, step }
}
