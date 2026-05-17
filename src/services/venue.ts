import Taro from '@tarojs/taro'
import { venuesCollection, actionsCollection, venueCourtsCollection, getDb } from './db'
import type { Venue, Court, VenueSlot } from '../types'

function normalizeVenue(raw: any): Venue {
  return {
    ...raw,
    id: raw.id || raw._id,
  }
}

export async function fetchVenues(filter?: string): Promise<Venue[]> {
  let query: any

  if (!filter || filter === '全部') {
    query = venuesCollection()
  } else if (filter === '高分') {
    const db = getDb()
    query = venuesCollection().where({ rating: db.command.gte(8.5) })
  } else if (filter === '平价') {
    const db = getDb()
    query = venuesCollection().where({ price: db.command.lte(70) })
  } else {
    query = venuesCollection().where({ tags: filter })
  }

  const { data } = await query.limit(20).get()
  return (data as any[]).map(normalizeVenue)
}

export async function fetchVenueById(id: string): Promise<Venue | null> {
  const { data } = await venuesCollection().doc(id).get()
  return data ? normalizeVenue(data) : null
}

export async function toggleFavoriteVenueCloud(venueId: string): Promise<boolean> {
  const db = getDb()
  const { data } = await actionsCollection()
    .where({ targetId: venueId, type: 'fav' })
    .get()

  if (data.length > 0) {
    await actionsCollection().doc(data[0]._id).remove()
    return false
  } else {
    await actionsCollection().add({
      data: { targetId: venueId, type: 'fav', createdAt: db.serverDate() },
    })
    return true
  }
}

export async function getUserFavoriteVenueIds(): Promise<string[]> {
  const { data } = await actionsCollection()
    .where({ type: 'fav' })
    .field({ targetId: true })
    .get()
  return data.map((d: any) => d.targetId)
}

export async function searchVenues(keyword: string): Promise<Venue[]> {
  const db = getDb()
  const reg = db.RegExp({ regexp: keyword, options: 'i' })
  const { data } = await venuesCollection()
    .where(db.command.or([
      { name: reg },
      { address: reg },
    ]))
    .limit(20)
    .get()
  return (data as any[]).map(normalizeVenue)
}

export async function filterVenuesByArea(area: string): Promise<Venue[]> {
  const db = getDb()
  const reg = db.RegExp({ regexp: area, options: 'i' })
  const { data } = await venuesCollection()
    .where({ address: reg })
    .limit(20)
    .get()
  return (data as any[]).map(normalizeVenue)
}

export async function fetchVenueOptions(): Promise<Array<{ id: string; name: string }>> {
  const { data } = await venuesCollection()
    .where({ status: 'approved' })
    .field({ name: true })
    .limit(50)
    .get()
  return (data as any[]).map((d: any) => ({ id: d._id, name: d.name }))
}

export async function fetchCourtsByVenueId(venueId: string): Promise<Court[]> {
  const { data } = await venueCourtsCollection()
    .where({ venueId })
    .orderBy('sortOrder', 'asc')
    .get()
  return (data as any[]).map((d: any) => ({ ...d, id: d._id || d.id }))
}

async function callVenueSchedule(action: string, data: Record<string, any> = {}): Promise<any> {
  const res = await Taro.cloud.callFunction({ name: 'venue-schedule', data: { action, ...data } }) as any
  const r = res?.result
  if (!r) throw new Error('云函数 venue-schedule 无响应')
  if (r.errCode && r.errCode !== 0) {
    const err: any = new Error(r.errMsg || `errCode ${r.errCode}`)
    err.errCode = r.errCode
    throw err
  }
  return r
}

export async function fetchSlotsByVenueAndDate(venueId: string, date: string, courtId?: string): Promise<VenueSlot[]> {
  const r = await callVenueSchedule('queryAvailableSlots', { venueId, date, courtId })
  const list: any[] = r.data || []
  return list.filter(s => s.status === 'available').map(s => ({ ...s, id: s.id }))
}

export async function fetchAllSlotsByVenueAndDate(venueId: string, date: string, courtId?: string): Promise<VenueSlot[]> {
  const r = await callVenueSchedule('queryAvailableSlots', { venueId, date, courtId })
  const list: any[] = r.data || []
  return list.map(s => ({ ...s, id: s.id }))
}

export interface SlotRef {
  venueId: string
  courtId: string
  date: string
  startTime: string
  endTime: string
  price: number
}

export async function createBooking(slot: SlotRef, matchId: string): Promise<string> {
  const r = await callVenueSchedule('createBooking', { ...slot, matchId })
  return r.bookingId
}

export async function cancelBookingsByMatch(matchId: string): Promise<number> {
  const r = await callVenueSchedule('cancelBooking', { matchId })
  return r.cancelled || 0
}

// ---------- Schedule template ----------

export interface WeeklySlot { start: string; end: string; price: number }
export interface CourtSchedule {
  courtId: string
  courtName: string
  weekly: {
    mon: WeeklySlot[]; tue: WeeklySlot[]; wed: WeeklySlot[]; thu: WeeklySlot[];
    fri: WeeklySlot[]; sat: WeeklySlot[]; sun: WeeklySlot[]
  }
}
export interface ScheduleTemplate {
  _id?: string
  venueId: string
  courts: CourtSchedule[]
  closures: string[]
  defaultBookableDays: number
  exists: boolean
}

export async function fetchVenueScheduleTemplate(venueId: string): Promise<ScheduleTemplate> {
  const r = await callVenueSchedule('getTemplate', { venueId })
  return r.data as ScheduleTemplate
}

export async function saveVenueScheduleTemplate(args: {
  venueId: string
  courts: CourtSchedule[]
  closures: string[]
  defaultBookableDays: number
  adminToken?: string
}): Promise<{ created: boolean }> {
  const data: any = {
    venueId: args.venueId,
    courts: args.courts,
    closures: args.closures,
    defaultBookableDays: args.defaultBookableDays,
  }
  if (args.adminToken) data.token = args.adminToken
  const r = await callVenueSchedule('saveTemplate', data)
  return { created: !!r.created }
}

export async function addVenueClosure(venueId: string, date: string, adminToken?: string): Promise<string[]> {
  const r = await callVenueSchedule('addClosure', { venueId, date, ...(adminToken ? { token: adminToken } : {}) })
  return r.closures || []
}

export async function removeVenueClosure(venueId: string, date: string, adminToken?: string): Promise<string[]> {
  const r = await callVenueSchedule('removeClosure', { venueId, date, ...(adminToken ? { token: adminToken } : {}) })
  return r.closures || []
}

function isStaleCloudFn(r: any): boolean {
  if (!r) return false
  if (r.errCode === 400 && typeof r.errMsg === 'string' && r.errMsg.includes('请填写必要信息')) return true
  return false
}

export async function fetchMyVenues(): Promise<Venue[]> {
  let res: any
  try {
    res = await Taro.cloud.callFunction({ name: 'venue-register', data: { action: 'getMine' } })
  } catch (e: any) {
    throw new Error(e?.errMsg || '网络异常，请检查网络后重试')
  }
  const r = res?.result
  if (isStaleCloudFn(r)) {
    throw new Error('云函数 venue-register 需要重新部署后才能使用')
  }
  if (!r || r.errCode !== 0) throw new Error(r?.errMsg || '获取我的场馆失败')
  return (r.data || []).map(normalizeVenue)
}

export async function fetchMyVenueById(venueId: string): Promise<Venue> {
  const res = await Taro.cloud.callFunction({ name: 'venue-register', data: { action: 'getOne', venueId } }) as any
  const r = res?.result
  if (isStaleCloudFn(r)) {
    throw new Error('云函数 venue-register 需要重新部署后才能使用')
  }
  if (!r || r.errCode !== 0) throw new Error(r?.errMsg || '获取场馆失败')
  return normalizeVenue(r.data)
}

export async function updateMyVenue(venueId: string, data: Partial<Venue>): Promise<void> {
  const res = await Taro.cloud.callFunction({ name: 'venue-register', data: { action: 'update', venueId, data } }) as any
  const r = res?.result
  if (isStaleCloudFn(r)) {
    throw new Error('云函数 venue-register 需要重新部署后才能使用')
  }
  if (!r || r.errCode !== 0) throw new Error(r?.errMsg || '更新失败')
}
