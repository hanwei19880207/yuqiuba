const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

async function validateAdmin(event) {
  const token = event.token || (event.headers && event.headers['x-admin-token'])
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

async function generateSlots(event) {
  const { venueId, courtId, courtName, startDate, endDate, times, price } = event
  if (!venueId || !courtId || !startDate || !endDate || !times || !price) {
    return { errCode: 400, errMsg: 'Missing required fields' }
  }

  const start = new Date(startDate)
  const end = new Date(endDate)

  // Plan all (date, start, end) combinations first
  const planned = []
  const dates = []
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    dates.push(dateStr)
    for (const t of times) {
      planned.push({ date: dateStr, start: t.start, end: t.end })
    }
  }

  if (planned.length > 500) {
    return { errCode: 400, errMsg: '单次最多生成 500 条，请缩小日期范围' }
  }
  if (planned.length === 0) {
    return { errCode: 400, errMsg: '没有可生成的时段' }
  }

  // Query existing slots for this (venue, court) in the date range, then dedupe
  const _ = db.command
  const { data: existing } = await db.collection('venue_slots')
    .where({ venueId, courtId, date: _.in(dates) })
    .field({ date: true, startTime: true, endTime: true })
    .limit(1000)
    .get()
  const existSet = new Set(existing.map(e => `${e.date}|${e.startTime}|${e.endTime}`))

  const toCreate = planned.filter(p => !existSet.has(`${p.date}|${p.start}|${p.end}`))
  const skipped = planned.length - toCreate.length

  if (toCreate.length === 0) {
    return { errCode: 0, created: 0, skipped, count: 0 }
  }

  const tasks = toCreate.map(p => db.collection('venue_slots').add({
    data: {
      venueId,
      courtId,
      courtName: courtName || '',
      date: p.date,
      startTime: p.start,
      endTime: p.end,
      price,
      status: 'available',
      lockedByMatchId: null,
    },
  }))

  await Promise.all(tasks)
  return { errCode: 0, created: toCreate.length, skipped, count: toCreate.length }
}

async function listSlots(event) {
  const { venueId, date, courtId } = event
  if (!venueId) return { errCode: 400, errMsg: 'Missing venueId' }
  const where = { venueId }
  if (date) where.date = date
  if (courtId) where.courtId = courtId
  const { data } = await db.collection('venue_slots')
    .where(where)
    .orderBy('date', 'asc')
    .orderBy('startTime', 'asc')
    .limit(100)
    .get()
  return { errCode: 0, data: data.map(d => ({ ...d, id: d._id })) }
}

async function dedupeSlots(event) {
  const { venueId } = event
  if (!venueId) return { errCode: 400, errMsg: 'Missing venueId' }

  // Paged scan to handle > 100 rows
  let allSlots = []
  let offset = 0
  while (true) {
    const { data } = await db.collection('venue_slots')
      .where({ venueId })
      .field({ courtId: true, date: true, startTime: true, endTime: true, status: true, lockedByMatchId: true })
      .skip(offset).limit(100)
      .get()
    allSlots = allSlots.concat(data)
    if (data.length < 100) break
    offset += 100
    if (offset > 5000) break
  }

  // Group by key, keep the locked one if any, else keep the first; remove the rest
  const groups = new Map()
  allSlots.forEach(s => {
    const key = `${s.courtId}|${s.date}|${s.startTime}|${s.endTime}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(s)
  })

  const toRemove = []
  groups.forEach(group => {
    if (group.length <= 1) return
    // Prefer keeping a locked slot over an available one
    group.sort((a, b) => {
      if (a.status === 'locked' && b.status !== 'locked') return -1
      if (b.status === 'locked' && a.status !== 'locked') return 1
      return 0
    })
    for (let i = 1; i < group.length; i++) toRemove.push(group[i]._id)
  })

  if (toRemove.length === 0) return { errCode: 0, removed: 0, total: allSlots.length }

  // wx-server-sdk does not support bulk remove by id list directly; do in chunks
  const chunkSize = 20
  let removed = 0
  for (let i = 0; i < toRemove.length; i += chunkSize) {
    const chunk = toRemove.slice(i, i + chunkSize)
    await Promise.all(chunk.map(id => db.collection('venue_slots').doc(id).remove().then(() => { removed++ }).catch(() => {})))
  }

  return { errCode: 0, removed, total: allSlots.length }
}

exports.main = async (event, context) => {
  const adminOpenid = await validateAdmin(event)
  if (!adminOpenid) return { errCode: 401, errMsg: 'Unauthorized' }

  const { action } = event
  switch (action) {
    case 'generate': return generateSlots(event)
    case 'list': return listSlots(event)
    case 'dedupe': return dedupeSlots(event)
    default: return { errCode: 400, errMsg: 'Unknown action' }
  }
}
