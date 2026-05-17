import Taro from '@tarojs/taro'
import { usersCollection } from './db'
import type { User } from '../types'

const USER_KEY = 'current_user'

export async function login(): Promise<{ openid: string; isNew: boolean }> {
  const res = await Taro.cloud.callFunction({ name: 'login' })
  const result = res.result as { openid: string; isNew: boolean }
  Taro.setStorageSync('openid', result.openid)
  return result
}

export function getOpenid(): string {
  return Taro.getStorageSync('openid') || ''
}

export function isLoggedIn(): boolean {
  return !!getOpenid()
}

function sanitizeImageRef(v: any): string {
  if (typeof v !== 'string') return ''
  if (!v) return ''
  if (v.startsWith('cloud://')) return v
  if (v.startsWith('https://')) return v
  return ''
}

export async function getProfile(): Promise<User | null> {
  const openid = getOpenid()
  if (!openid) return null

  const cached = Taro.getStorageSync(USER_KEY)
  let data: any[]
  try {
    const res = await usersCollection().where({ _openid: openid }).get()
    data = res.data
  } catch {
    return cached as User || null
  }
  if (data.length === 0) return cached as User || null

  const user = data[0] as any
  const profile: User = {
    id: user._id,
    name: user.nickName || '球友',
    avatar: sanitizeImageRef(user.avatarUrl),
    level: user.level || 'NTRP 2.5',
    bio: user.bio || '',
    stats: user.stats || { matches: 0, rating: 0, friends: 0, badges: 0 },
    bgImage: sanitizeImageRef(user.bgImage),
  }
  Taro.setStorageSync(USER_KEY, profile)
  return profile
}

export async function updateProfile(data: Partial<{ nickName: string; avatarUrl: string; level: string; bio: string; bgImage: string }>) {
  const openid = getOpenid()
  if (!openid) return

  const { data: users } = await usersCollection().where({ _openid: openid }).get()
  if (users.length > 0) {
    await usersCollection().doc(users[0]._id).update({ data })
  } else {
    await usersCollection().add({ data: { _openid: openid, ...data, stats: { matches: 0, rating: 0, friends: 0, badges: 0 }, createdAt: new Date() } })
  }
  Taro.removeStorageSync(USER_KEY)
}

export function clearUserCache() {
  Taro.removeStorageSync(USER_KEY)
  Taro.removeStorageSync('openid')
}
