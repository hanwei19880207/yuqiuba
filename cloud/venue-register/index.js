const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const EDITABLE_FIELDS = [
  'name', 'address', 'latitude', 'longitude', 'phone', 'openHours', 'price',
  'facilities', 'tags', 'images', 'image', 'contactPerson', 'description',
]

function pickFields(input) {
  const out = {}
  for (const k of EDITABLE_FIELDS) {
    if (input[k] !== undefined) out[k] = input[k]
  }
  return out
}

async function register(openid, event) {
  const { name, address, phone, images } = event
  if (!name || !address || !phone || !images || images.length === 0) {
    return { errCode: 400, errMsg: '请填写必要信息（名称、地址、电话、图片）' }
  }
  const venueData = {
    ...pickFields(event),
    rating: 0,
    reviews: 0,
    distance: '',
    scores: { env: 0, service: 0, value: 0 },
    status: 'pending',
    ownerOpenid: openid,
    createdAt: db.serverDate(),
  }
  const { _id } = await db.collection('venues').add({ data: venueData })
  return { errCode: 0, venueId: _id }
}

async function getMine(openid) {
  const { data } = await db.collection('venues')
    .where({ ownerOpenid: openid })
    .orderBy('createdAt', 'desc')
    .limit(50)
    .get()
  return { errCode: 0, data: data.map(d => ({ ...d, id: d._id })) }
}

async function getOne(openid, event) {
  const { venueId } = event
  if (!venueId) return { errCode: 400, errMsg: 'Missing venueId' }
  const { data } = await db.collection('venues').doc(venueId).get()
  if (!data) return { errCode: 404, errMsg: 'Venue not found' }
  if (data.ownerOpenid !== openid) return { errCode: 403, errMsg: 'Not the owner' }
  return { errCode: 0, data: { ...data, id: data._id } }
}

async function update(openid, event) {
  const { venueId, data: patch } = event
  if (!venueId || !patch || typeof patch !== 'object') {
    return { errCode: 400, errMsg: 'Missing venueId or data' }
  }
  const { data: existing } = await db.collection('venues').doc(venueId).get()
  if (!existing) return { errCode: 404, errMsg: 'Venue not found' }
  if (existing.ownerOpenid !== openid) return { errCode: 403, errMsg: '只能修改自己的场馆' }

  const safePatch = pickFields(patch)
  if (Object.keys(safePatch).length === 0) {
    return { errCode: 400, errMsg: '没有可更新的字段' }
  }
  if (safePatch.images !== undefined && (!Array.isArray(safePatch.images) || safePatch.images.length === 0)) {
    return { errCode: 400, errMsg: '至少保留一张图片' }
  }
  safePatch.updatedAt = db.serverDate()

  await db.collection('venues').doc(venueId).update({ data: safePatch })
  return { errCode: 0 }
}

exports.main = async (event) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID
  if (!openid) return { errCode: 401, errMsg: 'Unauthorized' }

  const action = event.action || 'register'
  switch (action) {
    case 'register': return register(openid, event)
    case 'getMine': return getMine(openid)
    case 'getOne': return getOne(openid, event)
    case 'update': return update(openid, event)
    default: return { errCode: 400, errMsg: 'Unknown action' }
  }
}
