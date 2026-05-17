export interface Comment {
  id: string
  author: string
  avatar: string
  content: string
  createdAt: string
}

export interface Post {
  id: string
  image: string
  title: string
  author: string
  avatar: string
  likes: number
  content?: string
  createdAt?: string
  comments?: Comment[]
  tags?: string[]
}

export interface Participant {
  id: string
  name: string
  avatar: string
  level: string
  openid?: string
}

export interface Match {
  id: string
  image: string
  title: string
  level: '初级' | '中级' | '高级'
  host: string
  hostLevel: string
  hostAvatar?: string
  hostOpenid?: string
  location: string
  time: string
  spots: { current: number; total: number }
  fee: number
  tags: string[]
  description?: string
  participants?: Participant[]
  status?: 'upcoming' | 'completed'
  venueId?: string
  courtId?: string
  bookingId?: string
  venueName?: string
  courtName?: string
  slotDate?: string
  slotTime?: string
  slotStart?: string
  slotEnd?: string
  venuePrice?: number
  paymentRequired?: boolean
  hostOrderId?: string
  perPersonFee?: number
  paidCount?: number
}

export interface Venue {
  id: string
  name: string
  image: string
  rating: number
  reviews: number
  distance: string
  price: number
  tags: string[]
  scores: { env: number; service: number; value: number }
  address?: string
  phone?: string
  openHours?: string
  facilities?: string[]
  images?: string[]
  latitude?: number
  longitude?: number
  status?: 'approved' | 'pending' | 'rejected'
  ownerOpenid?: string
  contactPerson?: string
  description?: string
  rejectReason?: string
  reviewedAt?: string
  reviewedBy?: string
}

export interface Court {
  id: string
  venueId: string
  name: string
  surface?: string
  indoor?: boolean
  sortOrder?: number
}

export interface VenueSlot {
  id: string
  venueId: string
  courtId: string
  courtName: string
  date: string
  startTime: string
  endTime: string
  price: number
  status: 'available' | 'locked' | 'used' | 'past'
  bookedByMatchId?: string | null
}

export interface User {
  id: string
  name: string
  avatar: string
  level: string
  bio: string
  stats: { matches: number; rating: number; friends: number; badges: number }
  bgImage?: string
}

export interface PublishForm {
  title: string
  sportType: string
  time: string
  venue: string
  maxPlayers: number
  fee: string
  description: string
}

export interface RatingScores {
  skill: number
  punctuality: number
  friendliness: number
}

export interface PeerRating {
  _id?: string
  matchId: string
  toOpenid: string
  fromName: string
  fromAvatar: string
  toName: string
  toAvatar: string
  scores: RatingScores
  comment?: string
  createdAt?: string
}

export interface AggregatedRating {
  skill: number
  punctuality: number
  friendliness: number
  count: number
}

export interface PaymentOrder {
  _id?: string
  id?: string
  matchId: string
  userId: string
  type: 'host_pay' | 'join_pay'
  outTradeNo: string
  transactionId?: string
  totalFee: number
  venueFee: number
  commissionFee: number
  status: 'pending' | 'paid' | 'refunded' | 'closed'
  refundNo?: string
  refundedAt?: string
  createdAt?: string
  paidAt?: string
}

export interface PlatformConfig {
  _id?: string
  key: string
  commissionType: 'percent' | 'fixed'
  commissionValue: number
  updatedAt?: string
}

export interface Wallet {
  _id?: string
  openid: string
  balance: number
  totalEarned: number
  totalWithdrawn: number
  updatedAt?: string
}
