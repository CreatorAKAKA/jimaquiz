import { DEPTH_SCALE } from './depthConfig'
import { ENVIRONMENTS } from './environment'
import type { Environment } from './environment'

const DEPTH_COLORS = [
  { depth: 0, color: [80, 185, 235] },
  { depth: 500, color: [53, 74, 178] },
  { depth: 1500, color: [29, 26, 89] },
  { depth: 3000, color: [3, 6, 22] },
  { depth: 6000, color: [1, 2, 8] },
].map(stop => ({
  ...stop,
  depth: stop.depth * DEPTH_SCALE,
}))

export function getOceanColor(
  depth: number,
  environment: Environment = 'day'
): string {
  const colors = DEPTH_COLORS.map((stop, index) =>
    index === 0
      ? { ...stop, color: ENVIRONMENTS[environment].ocean }
      : stop
  )
  for (let i = 1; i < colors.length; i++) {
    const start = colors[i - 1]
    const end = colors[i]

    if (depth <= end.depth) {
      const t = (depth - start.depth) /
        (end.depth - start.depth)

      const rgb = start.color.map((value, index) =>
        Math.round(value + (end.color[index] - value) * t)
      )

      return `rgb(${rgb.join(', ')})`
    }
  }

  return 'rgb(1, 2, 8)'
}