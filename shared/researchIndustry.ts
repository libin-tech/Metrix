import type { IndustryMetric, IndustryPeer } from './research.js'

export function rankIndustryPeers(peers: IndustryPeer[], metric: IndustryMetric) {
  const sorted = peers
    .flatMap((peer) => {
      const value = peer.values[metric]
      return value != null && Number.isFinite(value) ? [{ ...peer, value }] : []
    })
    .sort((a, b) => b.value - a.value || a.code.localeCompare(b.code))
  let rank = 0
  return sorted.map((peer, index) => {
    if (index === 0 || peer.value !== sorted[index - 1].value) rank = index + 1
    return { ...peer, rank }
  })
}
