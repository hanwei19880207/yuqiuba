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

async function listCourts(event) {
  const { venueId } = event
  if (!venueId) return { errCode: 400, errMsg: 'Missing venueId' }
  const { data } = await db.collection('venue_courts')
    .where({ venueId })
    .orderBy('sortOrder', 'asc')
    .get()
  return { errCode: 0, data: data.map(d => ({ ...d, id: d._id })) }
}

async function addCourt(event) {
  const { venueId, name, surface, indoor, sortOrder } = event
  if (!venueId || !name) return { errCode: 400, errMsg: 'Missing venueId or name' }
  const { _id } = await db.collection('venue_courts').add({
    data: { venueId, name, surface: surface || '硬地', indoor: !!indoor, sortOrder: sortOrder || 1 },
  })
  return { errCode: 0, courtId: _id }
}

async function deleteCourt(event) {
  const { courtId } = event
  if (!courtId) return { errCode: 400, errMsg: 'Missing courtId' }
  await db.collection('venue_courts').doc(courtId).remove()
  return { errCode: 0 }
}

exports.main = async (event, context) => {
  const adminOpenid = await validateAdmin(event)
  if (!adminOpenid) return { errCode: 401, errMsg: 'Unauthorized' }

  const { action } = event
  switch (action) {
    case 'list': return listCourts(event)
    case 'add': return addCourt(event)
    case 'delete': return deleteCourt(event)
    default: return { errCode: 400, errMsg: 'Unknown action' }
  }
}
