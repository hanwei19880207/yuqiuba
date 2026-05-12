import Taro from '@tarojs/taro'
import { matchesCollection, actionsCollection, getDb } from './db'
import { getOpenid } from './user'
import { createNotification } from './notification'
import type { Match } from '../types'

function formatDate(val: any): string {
  if (!val) return ''
  if (typeof val === 'string') return val
  if (val instanceof Date) {
    const m = val.getMonth() + 1
    const d = val.getDate()
    return `${m}月${d}日`
  }
  if (val.$date) return formatDate(new Date(val.$date))
  return String(val)
}

function normalizeMatch(raw: any): Match {
  return {
    ...raw,
    id: raw.id || raw._id,
    createdAt: formatDate(raw.createdAt),
  }
}

async function resolveMatchCloudUrls(matches: Match[]): Promise<Match[]> {
  const fileIds: string[] = []
  for (const m of matches) {
    if (m.hostAvatar && m.hostAvatar.startsWith('cloud://')) fileIds.push(m.hostAvatar)
    if (m.image && m.image.startsWith('cloud://')) fileIds.push(m.image)
    for (const p of m.participants || []) {
      if (p.avatar && p.avatar.startsWith('cloud://')) fileIds.push(p.avatar)
    }
  }
  if (fileIds.length === 0) return matches
  const unique = [...new Set(fileIds)]
  const urlMap = new Map<string, string>()
  try {
    const res = await Taro.cloud.getTempFileURL({ fileList: unique })
    for (const f of res.fileList) {
      if (f.tempFileURL) urlMap.set(f.fileID, f.tempFileURL)
    }
  } catch {}
  if (urlMap.size === 0) return matches
  const resolve = (url: string) => urlMap.get(url) || url
  return matches.map(m => ({
    ...m,
    hostAvatar: m.hostAvatar ? resolve(m.hostAvatar) : m.hostAvatar,
    image: m.image ? resolve(m.image) : m.image,
    participants: (m.participants || []).map(p => ({
      ...p,
      avatar: p.avatar ? resolve(p.avatar) : p.avatar,
    })),
  }))
}

export async function fetchMatches(filter?: string): Promise<Match[]> {
  let query = matchesCollection().orderBy('createdAt', 'desc')
  if (filter && filter !== '全部') {
    query = matchesCollection().where({ level: filter }).orderBy('createdAt', 'desc')
  }
  const { data } = await query.limit(20).get()
  const matches = (data as any[]).map(normalizeMatch)
  return resolveMatchCloudUrls(matches)
}

export async function fetchMatchById(id: string): Promise<Match | null> {
  const { data } = await matchesCollection().doc(id).get()
  if (!data) return null
  const match = normalizeMatch(data)
  const [resolved] = await resolveMatchCloudUrls([match])
  return resolved
}

export async function createMatch(matchData: Omit<Match, 'id'>): Promise<string> {
  const db = getDb()
  const { _id } = await matchesCollection().add({
    data: { ...matchData, createdAt: db.serverDate() },
  })
  return _id as string
}

export async function joinMatchCloud(matchId: string, participant: { name: string; avatar: string; level: string }) {
  const db = getDb()
  const openid = getOpenid()
  await matchesCollection().doc(matchId).update({
    data: {
      'spots.current': db.command.inc(1),
      participants: db.command.push({ each: [{ ...participant, openid }] }),
    },
  })
  await actionsCollection().add({
    data: { targetId: matchId, type: 'join', createdAt: db.serverDate() },
  })
  // Notify the match host
  const matchDoc = await matchesCollection().doc(matchId).get()
  const matchData = matchDoc.data as any
  if (matchData?.hostOpenid) {
    createNotification(matchData.hostOpenid, 'match', '有人加入了你的约球', `${participant.name} 加入了你的约球`, matchId).catch(() => {})
  }
}

export async function getUserJoinedMatchIds(): Promise<string[]> {
  const { data } = await actionsCollection()
    .where({ type: 'join' })
    .field({ targetId: true })
    .get()
  return data.map((d: any) => d.targetId)
}

export async function completeMatch(matchId: string): Promise<void> {
  await matchesCollection().doc(matchId).update({
    data: { status: 'completed' },
  })
}

export async function updateMatch(matchId: string, data: Partial<Omit<Match, 'id'>>): Promise<void> {
  await matchesCollection().doc(matchId).update({ data })
}

export function isMatchHost(match: Match): boolean {
  const openid = getOpenid()
  return !!openid && match.hostOpenid === openid
}

export function isMatchCompleted(match: Match): boolean {
  return match.status === 'completed'
}
