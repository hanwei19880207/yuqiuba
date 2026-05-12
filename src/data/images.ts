const tennisCourt1 = 'https://images.unsplash.com/photo-1572854252129-a18ce4979ff4?w=800&q=80'
const tennisCourt2 = 'https://images.unsplash.com/photo-1567220720374-a67f33b2a6b9?w=800&q=80'
const tennisPlayer1 = 'https://images.unsplash.com/photo-1709403552725-97e0ba206cb8?w=800&q=80'
const tennisBall = 'https://images.unsplash.com/photo-1585500198661-a2c94143964d?w=800&q=80'
const tennisRacket = 'https://images.unsplash.com/photo-1602211844066-d3bb556e983b?w=800&q=80'
const tennisDoubles = 'https://images.unsplash.com/photo-1624046271230-3de4a809550c?w=800&q=80'
const venue1 = 'https://images.unsplash.com/photo-1776823607997-9cea89aad7b8?w=800&q=80'
const venue2 = 'https://images.unsplash.com/photo-1761971975769-97e598bf526b?w=800&q=80'
const venue3 = 'https://images.unsplash.com/photo-1551773188-0801da12ddae?w=800&q=80'

const POST_IMAGES = [tennisCourt1, tennisRacket, tennisCourt2, tennisPlayer1, tennisBall, tennisDoubles, tennisCourt1, tennisPlayer1, tennisRacket, tennisDoubles, tennisBall, tennisCourt2]
const MATCH_IMAGES = [tennisCourt1, tennisDoubles, tennisCourt2, venue1, venue2, venue3]
const VENUE_IMAGES = [venue1, venue2, venue3, venue1, venue2, venue3]

function safeIndex(index: number): number {
  return Number.isFinite(index) ? Math.abs(index) : 0
}

function hashStr(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i)
    hash |= 0
  }
  return Math.abs(hash)
}

export function getPostImage(index: number | string): string {
  const i = typeof index === 'string' ? hashStr(index) : safeIndex(index)
  return POST_IMAGES[i % POST_IMAGES.length]
}

export function getMatchImage(index: number | string): string {
  const i = typeof index === 'string' ? hashStr(index) : safeIndex(index)
  return MATCH_IMAGES[i % MATCH_IMAGES.length]
}

export function getVenueImage(index: number | string): string {
  const i = typeof index === 'string' ? hashStr(index) : safeIndex(index)
  return VENUE_IMAGES[i % VENUE_IMAGES.length]
}

export function getVenueImages(index: number | string): string[] {
  const base = (typeof index === 'string' ? hashStr(index) : safeIndex(index)) % 3
  return [VENUE_IMAGES[base], VENUE_IMAGES[(base + 1) % 3], VENUE_IMAGES[(base + 2) % 3]]
}
