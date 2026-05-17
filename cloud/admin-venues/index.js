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

async function listVenues(event) {
  const { status, skip = 0, limit = 20 } = event
  let query = db.collection('venues')
  if (status && status !== 'all') {
    query = query.where({ status })
  }
  const { data } = await query.orderBy('createdAt', 'desc').skip(skip).limit(limit).get()
  const countRes = await (status && status !== 'all'
    ? db.collection('venues').where({ status }).count()
    : db.collection('venues').count())
  return { errCode: 0, data: data.map(d => ({ ...d, id: d._id })), total: countRes.total }
}

async function getVenue(event) {
  const { venueId } = event
  if (!venueId) return { errCode: 400, errMsg: 'Missing venueId' }
  const { data } = await db.collection('venues').doc(venueId).get()
  return { errCode: 0, data: { ...data, id: data._id } }
}

async function approveVenue(event, adminOpenid) {
  const { venueId } = event
  if (!venueId) return { errCode: 400, errMsg: 'Missing venueId' }
  await db.collection('venues').doc(venueId).update({
    data: { status: 'approved', reviewedAt: new Date().toISOString(), reviewedBy: adminOpenid },
  })
  return { errCode: 0 }
}

async function rejectVenue(event, adminOpenid) {
  const { venueId, reason } = event
  if (!venueId) return { errCode: 400, errMsg: 'Missing venueId' }
  await db.collection('venues').doc(venueId).update({
    data: { status: 'rejected', rejectReason: reason || '', reviewedAt: new Date().toISOString(), reviewedBy: adminOpenid },
  })
  return { errCode: 0 }
}

async function updateVenue(event) {
  const { venueId, data: updateData } = event
  if (!venueId) return { errCode: 400, errMsg: 'Missing venueId' }
  if (!updateData || typeof updateData !== 'object') return { errCode: 400, errMsg: 'Missing data' }
  const allowed = ['name', 'address', 'phone', 'openHours', 'price', 'facilities', 'tags', 'images', 'image', 'contactPerson', 'description', 'latitude', 'longitude']
  const filtered = {}
  for (const key of allowed) {
    if (updateData[key] !== undefined) filtered[key] = updateData[key]
  }
  await db.collection('venues').doc(venueId).update({ data: filtered })
  return { errCode: 0 }
}

exports.main = async (event, context) => {
  const adminOpenid = await validateAdmin(event)
  if (!adminOpenid) return { errCode: 401, errMsg: 'Unauthorized' }

  const { action } = event
  switch (action) {
    case 'list': return listVenues(event)
    case 'get': return getVenue(event)
    case 'approve': return approveVenue(event, adminOpenid)
    case 'reject': return rejectVenue(event, adminOpenid)
    case 'update': return updateVenue(event)
    default: return { errCode: 400, errMsg: 'Unknown action' }
  }
}
