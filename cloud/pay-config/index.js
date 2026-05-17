const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

async function validateToken(token) {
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

exports.main = async (event) => {
  const { action, token, commissionType, commissionValue } = event

  if (action === 'get_public') {
    const { data } = await db.collection('platform_config').where({ key: 'commission' }).get()
    if (data.length === 0) {
      return { data: { commissionType: 'percent', commissionValue: 5 } }
    }
    return { data: data[0] }
  }

  if (action === 'get_wallet') {
    const { OPENID } = cloud.getWXContext()
    const { data } = await db.collection('wallet').where({ openid: OPENID }).limit(1).get()
    if (data.length === 0) {
      return { data: { balance: 0, totalEarned: 0, totalWithdrawn: 0 } }
    }
    return { data: data[0] }
  }

  const admin = await validateToken(token)
  if (!admin) return { errCode: 401, errMsg: '未授权' }

  if (action === 'get') {
    const { data } = await db.collection('platform_config').where({ key: 'commission' }).get()
    if (data.length === 0) {
      return { data: { commissionType: 'percent', commissionValue: 5 } }
    }
    return { data: data[0] }
  }

  if (action === 'update') {
    if (!commissionType || commissionValue === undefined) {
      return { errCode: 400, errMsg: '参数不完整' }
    }
    const { data } = await db.collection('platform_config').where({ key: 'commission' }).get()
    const updateData = {
      key: 'commission',
      commissionType,
      commissionValue: Number(commissionValue),
      updatedAt: db.serverDate(),
    }
    if (data.length === 0) {
      await db.collection('platform_config').add({ data: updateData })
    } else {
      await db.collection('platform_config').doc(data[0]._id).update({ data: updateData })
    }
    return { errCode: 0, errMsg: '更新成功' }
  }

  return { errCode: 400, errMsg: '未知操作' }
}
