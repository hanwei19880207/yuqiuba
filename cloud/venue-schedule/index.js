const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const DEFAULT_BOOKABLE_DAYS = 14
const MAX_BOOKABLE_DAYS = 60

// ---------- Auth helpers ----------

async function validateAdmin(event) {
  const token = event.token
  if (!token) return null
  const { data } = await db.collection('admin_sessions')
    .where({ token, status: 'confirmed' })
    .orderBy('confirmedAt', 'desc')
    .limit(1)
    .get()
  if (data.length === 0) return null
  const session = data[0]
  const age = Date.now() - new Date(session.confirmedAt).getTime()
  if (age > 24 * 3600 * 1000) return null
  return session.openid
}

async function isVenueOwner(venueId, openid) {
  if (!venueId || !openid) return false
  try {
    const { data } = await db.collection('venues').doc(venueId).get()
    return !!data && data.ownerOpenid === openid
  } catch { return false }
}

// admin OR venue owner
async function canManageVenue(event, venueId) {
  const wx = cloud.getWXContext()
  const openid = wx.OPENID
  const adminOpenid = await validateAdmin(event)
  if (adminOpenid) return { ok: true, role: 'admin', openid: adminOpenid }
  if (openid && await isVenueOwner(venueId, openid)) return { ok: true, role: 'owner', openid }
  return { ok: false }
}

// ---------- Date helpers ----------

function pad2(n) { return String(n).padStart(2, '0') }
function dateKey(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}` }
function parseDateKey(s) {
  // Parse "YYYY-MM-DD" as local-date at midnight; JS Date constructor is fine here in cloud (UTC),
  // but for our purposes we only care about (year, month, day) and dayOfWeek
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
function dayOfWeekKey(d) { return DOW[d.getDay()] }

function timeToMinutes(t) {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}
function overlap(aStart, aEnd, bStart, bEnd) {
  return Math.max(aStart, bStart) < Math.min(aEnd, bEnd)
}

// ---------- Template ops ----------

function emptyWeekly() {
  return { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] }
}

function sanitizeWeekly(weekly) {
  const out = emptyWeekly()
  if (!weekly || typeof weekly !== 'object') return out
  for (const k of DOW) {
    const day = Array.isArray(weekly[k]) ? weekly[k] : []
    const cleaned = []
    for (const s of day) {
      if (!s || typeof s !== 'object') continue
      const start = String(s.start || '').match(/^\d{2}:\d{2}$/) ? s.start : null
      const end = String(s.end || '').match(/^\d{2}:\d{2}$/) ? s.end : null
      const price = Number(s.price)
      if (!start || !end) continue
      if (timeToMinutes(end) <= timeToMinutes(start)) continue
      if (!Number.isFinite(price) || price < 0) continue
      cleaned.push({ start, end, price })
    }
    cleaned.sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start))
    // overlap check: error early so admin sees it on save
    for (let i = 1; i < cleaned.length; i++) {
      if (timeToMinutes(cleaned[i].start) < timeToMinutes(cleaned[i - 1].end)) {
        throw new Error(`${k} 同一天的时段不能重叠：${cleaned[i - 1].start}-${cleaned[i - 1].end} 与 ${cleaned[i].start}-${cleaned[i].end}`)
      }
    }
    out[k] = cleaned
  }
  return out
}

async function getTemplate(event) {
  const { venueId } = event
  if (!venueId) return { errCode: 400, errMsg: 'Missing venueId' }
  const { data } = await db.collection('venue_schedules').where({ venueId }).limit(1).get()
  if (data.length === 0) {
    return { errCode: 0, data: { venueId, courts: [], closures: [], defaultBookableDays: DEFAULT_BOOKABLE_DAYS, exists: false } }
  }
  const doc = data[0]
  return {
    errCode: 0,
    data: {
      _id: doc._id,
      venueId: doc.venueId,
      courts: Array.isArray(doc.courts) ? doc.courts : [],
      closures: Array.isArray(doc.closures) ? doc.closures : [],
      defaultBookableDays: doc.defaultBookableDays || DEFAULT_BOOKABLE_DAYS,
      exists: true,
    },
  }
}

async function saveTemplate(event) {
  const { venueId, courts, closures, defaultBookableDays } = event
  if (!venueId) return { errCode: 400, errMsg: 'Missing venueId' }
  const auth = await canManageVenue(event, venueId)
  if (!auth.ok) return { errCode: 403, errMsg: '无权管理此场馆' }

  let normalizedCourts
  try {
    normalizedCourts = (Array.isArray(courts) ? courts : []).map(c => {
      if (!c || !c.courtId) throw new Error('court 缺 courtId')
      return {
        courtId: String(c.courtId),
        courtName: String(c.courtName || ''),
        weekly: sanitizeWeekly(c.weekly),
      }
    })
  } catch (e) {
    return { errCode: 400, errMsg: e.message || 'courts 字段不合法' }
  }

  const normalizedClosures = Array.isArray(closures)
    ? closures.filter(c => typeof c === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c))
    : []
  const bookableDays = Math.min(Math.max(1, Number(defaultBookableDays) || DEFAULT_BOOKABLE_DAYS), MAX_BOOKABLE_DAYS)

  const { data } = await db.collection('venue_schedules').where({ venueId }).limit(1).get()
  const payload = {
    venueId,
    courts: normalizedCourts,
    closures: normalizedClosures,
    defaultBookableDays: bookableDays,
    updatedAt: db.serverDate(),
    updatedBy: auth.openid,
  }
  if (data.length === 0) {
    payload.createdAt = db.serverDate()
    const { _id } = await db.collection('venue_schedules').add({ data: payload })
    return { errCode: 0, _id, created: true }
  }
  await db.collection('venue_schedules').doc(data[0]._id).update({ data: payload })
  return { errCode: 0, _id: data[0]._id, created: false }
}

async function addClosure(event) {
  const { venueId, date } = event
  if (!venueId || !date) return { errCode: 400, errMsg: 'Missing venueId/date' }
  const auth = await canManageVenue(event, venueId)
  if (!auth.ok) return { errCode: 403, errMsg: '无权管理此场馆' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { errCode: 400, errMsg: 'date 格式错误' }
  const { data } = await db.collection('venue_schedules').where({ venueId }).limit(1).get()
  if (data.length === 0) return { errCode: 404, errMsg: '请先保存周时段模板' }
  const closures = Array.isArray(data[0].closures) ? data[0].closures : []
  if (!closures.includes(date)) closures.push(date)
  closures.sort()
  await db.collection('venue_schedules').doc(data[0]._id).update({ data: { closures, updatedAt: db.serverDate() } })
  return { errCode: 0, closures }
}

async function removeClosure(event) {
  const { venueId, date } = event
  if (!venueId || !date) return { errCode: 400, errMsg: 'Missing venueId/date' }
  const auth = await canManageVenue(event, venueId)
  if (!auth.ok) return { errCode: 403, errMsg: '无权管理此场馆' }
  const { data } = await db.collection('venue_schedules').where({ venueId }).limit(1).get()
  if (data.length === 0) return { errCode: 404, errMsg: 'Schedule not found' }
  const closures = (Array.isArray(data[0].closures) ? data[0].closures : []).filter(c => c !== date)
  await db.collection('venue_schedules').doc(data[0]._id).update({ data: { closures, updatedAt: db.serverDate() } })
  return { errCode: 0, closures }
}

// ---------- Slot query ----------

async function queryAvailableSlots(event) {
  const { venueId, date, courtId } = event
  if (!venueId || !date) return { errCode: 400, errMsg: 'Missing venueId/date' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { errCode: 400, errMsg: 'date 格式错误' }

  const { data: schedules } = await db.collection('venue_schedules').where({ venueId }).limit(1).get()
  if (schedules.length === 0) return { errCode: 0, data: [] }

  const schedule = schedules[0]
  if ((schedule.closures || []).includes(date)) {
    return { errCode: 0, data: [], closed: true, closureReason: '场馆休业' }
  }

  const dow = dayOfWeekKey(parseDateKey(date))
  const today = dateKey(new Date())
  const isPast = date < today

  // gather courts to consider
  const courtsToQuery = (schedule.courts || []).filter(c => !courtId || c.courtId === courtId)

  // booking lookup keyed by courtId|date
  const courtIds = courtsToQuery.map(c => c.courtId)
  let bookings = []
  if (courtIds.length > 0) {
    const { data } = await db.collection('venue_bookings')
      .where({ venueId, date, courtId: _.in(courtIds), status: 'confirmed' })
      .limit(100)
      .get()
    bookings = data
  }

  const slots = []
  for (const court of courtsToQuery) {
    const dayTemplate = (court.weekly && court.weekly[dow]) || []
    for (const s of dayTemplate) {
      const sMin = timeToMinutes(s.start)
      const eMin = timeToMinutes(s.end)
      const conflict = bookings.find(b => b.courtId === court.courtId && overlap(timeToMinutes(b.startTime), timeToMinutes(b.endTime), sMin, eMin))
      slots.push({
        id: `${court.courtId}|${date}|${s.start}|${s.end}`, // synthetic id; not a DB row
        venueId,
        courtId: court.courtId,
        courtName: court.courtName || '',
        date,
        startTime: s.start,
        endTime: s.end,
        price: s.price,
        status: isPast ? 'past' : (conflict ? 'locked' : 'available'),
        bookedByMatchId: conflict ? conflict.matchId : null,
      })
    }
  }
  slots.sort((a, b) => {
    if (a.courtId !== b.courtId) return a.courtId < b.courtId ? -1 : 1
    return timeToMinutes(a.startTime) - timeToMinutes(b.startTime)
  })
  return { errCode: 0, data: slots, dow, isPast }
}

// ---------- Bookings ----------

async function createBooking(event) {
  // Atomically reserve a slot for a match.
  const wx = cloud.getWXContext()
  const openid = wx.OPENID
  if (!openid) return { errCode: 401, errMsg: 'Unauthorized' }

  const { venueId, courtId, date, startTime, endTime, matchId, price } = event
  if (!venueId || !courtId || !date || !startTime || !endTime || !matchId) {
    return { errCode: 400, errMsg: '缺参数' }
  }

  // Verify the slot exists in the template
  const { data: schedules } = await db.collection('venue_schedules').where({ venueId }).limit(1).get()
  if (schedules.length === 0) return { errCode: 404, errMsg: '场馆未配置时段' }
  const schedule = schedules[0]
  if ((schedule.closures || []).includes(date)) return { errCode: 409, errMsg: '该日期已关闭' }
  const dow = dayOfWeekKey(parseDateKey(date))
  const court = (schedule.courts || []).find(c => c.courtId === courtId)
  if (!court) return { errCode: 404, errMsg: '场地未找到' }
  const exists = (court.weekly?.[dow] || []).some(s => s.start === startTime && s.end === endTime)
  if (!exists) return { errCode: 400, errMsg: '该时段不在模板内' }

  // Conflict check
  const { data: clashes } = await db.collection('venue_bookings')
    .where({ venueId, courtId, date, status: 'confirmed' })
    .limit(50)
    .get()
  const sMin = timeToMinutes(startTime)
  const eMin = timeToMinutes(endTime)
  const conflict = clashes.find(b => overlap(timeToMinutes(b.startTime), timeToMinutes(b.endTime), sMin, eMin))
  if (conflict) return { errCode: 409, errMsg: '该时段已被预订' }

  const { _id } = await db.collection('venue_bookings').add({
    data: {
      venueId, courtId, date, startTime, endTime, matchId,
      price: Number(price) || 0,
      bookedByOpenid: openid,
      status: 'confirmed',
      createdAt: db.serverDate(),
    },
  })
  return { errCode: 0, bookingId: _id }
}

async function cancelBooking(event) {
  const wx = cloud.getWXContext()
  const openid = wx.OPENID
  const { matchId } = event
  if (!matchId) return { errCode: 400, errMsg: 'Missing matchId' }
  const { data } = await db.collection('venue_bookings').where({ matchId, status: 'confirmed' }).get()
  let cancelled = 0
  for (const b of data) {
    // owner or admin only
    const adminOpenid = await validateAdmin(event)
    if (!adminOpenid && b.bookedByOpenid !== openid) continue
    await db.collection('venue_bookings').doc(b._id).update({
      data: { status: 'cancelled', cancelledAt: db.serverDate() },
    })
    cancelled++
  }
  return { errCode: 0, cancelled }
}

async function listBookings(event) {
  const { venueId, date } = event
  if (!venueId) return { errCode: 400, errMsg: 'Missing venueId' }
  const where = { venueId, status: 'confirmed' }
  if (date) where.date = date
  const { data } = await db.collection('venue_bookings')
    .where(where)
    .orderBy('date', 'asc')
    .orderBy('startTime', 'asc')
    .limit(100)
    .get()
  return { errCode: 0, data: data.map(d => ({ ...d, id: d._id })) }
}

// ---------- One-time migration: lift legacy venue_slots into the new model ----------

async function migrateOldSlots(event) {
  const adminOpenid = await validateAdmin(event)
  if (!adminOpenid) return { errCode: 401, errMsg: 'Admin only' }

  // 1) For each venue with slots, build weekly templates from existing rows.
  //    We treat each unique (courtId, dayOfWeek, startTime, endTime, price) as a recurring entry.
  let cursor = 0
  let allSlots = []
  while (true) {
    const { data } = await db.collection('venue_slots').skip(cursor).limit(100).get()
    allSlots = allSlots.concat(data)
    if (data.length < 100) break
    cursor += 100
    if (cursor > 5000) break
  }

  if (allSlots.length === 0) return { errCode: 0, message: '没有旧时段数据可迁移', migrated: 0, bookings: 0 }

  const byVenue = new Map()
  const lockedSlots = []
  for (const s of allSlots) {
    if (!s.venueId || !s.courtId || !s.date || !s.startTime || !s.endTime) continue
    if (!byVenue.has(s.venueId)) byVenue.set(s.venueId, new Map())
    const courtsMap = byVenue.get(s.venueId)
    if (!courtsMap.has(s.courtId)) {
      courtsMap.set(s.courtId, { courtId: s.courtId, courtName: s.courtName || '', weekly: emptyWeekly() })
    }
    const court = courtsMap.get(s.courtId)
    const dow = dayOfWeekKey(parseDateKey(s.date))
    const key = `${s.startTime}|${s.endTime}|${s.price || 0}`
    if (!court.weekly[dow].some(x => `${x.start}|${x.end}|${x.price}` === key)) {
      court.weekly[dow].push({ start: s.startTime, end: s.endTime, price: Number(s.price) || 0 })
    }
    if (s.status === 'locked' && s.lockedByMatchId) lockedSlots.push(s)
  }

  // 2) Write/merge schedule docs (don't overwrite existing admin-edited templates)
  let templatesCreated = 0
  for (const [venueId, courtsMap] of byVenue.entries()) {
    const { data: existing } = await db.collection('venue_schedules').where({ venueId }).limit(1).get()
    if (existing.length > 0) continue // respect manually-edited templates
    // sort each day by start time
    const courts = []
    for (const court of courtsMap.values()) {
      const weekly = emptyWeekly()
      for (const k of DOW) {
        weekly[k] = (court.weekly[k] || []).slice().sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start))
      }
      courts.push({ courtId: court.courtId, courtName: court.courtName, weekly })
    }
    await db.collection('venue_schedules').add({
      data: {
        venueId,
        courts,
        closures: [],
        defaultBookableDays: DEFAULT_BOOKABLE_DAYS,
        createdAt: db.serverDate(),
        updatedAt: db.serverDate(),
        migratedFrom: 'venue_slots',
      },
    })
    templatesCreated++
  }

  // 3) Convert locked slots to bookings
  let bookingsCreated = 0
  for (const s of lockedSlots) {
    const { data: dupCheck } = await db.collection('venue_bookings')
      .where({ matchId: s.lockedByMatchId, courtId: s.courtId, date: s.date }).limit(1).get()
    if (dupCheck.length > 0) continue
    await db.collection('venue_bookings').add({
      data: {
        venueId: s.venueId,
        courtId: s.courtId,
        date: s.date,
        startTime: s.startTime,
        endTime: s.endTime,
        matchId: s.lockedByMatchId,
        price: Number(s.price) || 0,
        bookedByOpenid: s.lockedByOpenid || '',
        status: 'confirmed',
        createdAt: db.serverDate(),
        migratedFrom: 'venue_slots',
      },
    })
    bookingsCreated++
  }

  return {
    errCode: 0,
    venuesProcessed: byVenue.size,
    templatesCreated,
    bookingsCreated,
    locksFound: lockedSlots.length,
    totalSlotsScanned: allSlots.length,
  }
}

// ---------- Entrypoint ----------

exports.main = async (event) => {
  try {
    const action = event.action
    switch (action) {
      case 'getTemplate': return await getTemplate(event)
      case 'saveTemplate': return await saveTemplate(event)
      case 'addClosure': return await addClosure(event)
      case 'removeClosure': return await removeClosure(event)
      case 'queryAvailableSlots': return await queryAvailableSlots(event)
      case 'createBooking': return await createBooking(event)
      case 'cancelBooking': return await cancelBooking(event)
      case 'listBookings': return await listBookings(event)
      case 'migrateOldSlots': return await migrateOldSlots(event)
      default: return { errCode: 400, errMsg: 'Unknown action: ' + action }
    }
  } catch (e) {
    return { errCode: 500, errMsg: e.message || String(e) }
  }
}
