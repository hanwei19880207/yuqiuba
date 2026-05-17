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

exports.main = async (event, context) => {
  const adminOpenid = await validateAdmin(event)
  if (!adminOpenid) return { errCode: 401, errMsg: 'Unauthorized' }

  const [users, matches, venues, pendingVenues] = await Promise.all([
    db.collection('users').count(),
    db.collection('matches').count(),
    db.collection('venues').count(),
    db.collection('venues').where({ status: 'pending' }).count(),
  ])

  return {
    errCode: 0,
    data: {
      users: users.total,
      matches: matches.total,
      venues: venues.total,
      pendingVenues: pendingVenues.total,
    },
  }
}
