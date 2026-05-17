const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const crypto = require('crypto')

function generateId() {
  return crypto.randomBytes(16).toString('hex')
}

async function createScene() {
  const scene = generateId()
  await db.collection('admin_sessions').add({
    data: { scene, status: 'pending', createdAt: new Date() },
  })

  try {
    const result = await cloud.openapi.wxacode.getUnlimited({
      scene: scene,
      page: 'pages/admin-confirm/index',
      width: 280,
      envVersion: 'trial',
    })
    const uploadRes = await cloud.uploadFile({
      cloudPath: `admin-qr/${scene}.png`,
      fileContent: result.buffer,
    })
    const { fileList } = await cloud.getTempFileURL({ fileList: [uploadRes.fileID] })
    return { errCode: 0, scene, qrUrl: fileList[0].tempFileURL }
  } catch (err) {
    return { errCode: 0, scene, qrUrl: '', errMsg: 'QR generation failed, use scene directly' }
  }
}

async function checkScene(event) {
  const { scene } = event
  if (!scene) return { errCode: 400, errMsg: 'Missing scene' }

  const { data } = await db.collection('admin_sessions')
    .where({ scene })
    .limit(1)
    .get()

  if (data.length === 0) return { errCode: 404, errMsg: 'Scene not found' }

  const session = data[0]
  if (session.status === 'confirmed') {
    return { errCode: 0, status: 'confirmed', token: session.token }
  }

  const age = Date.now() - new Date(session.createdAt).getTime()
  if (age > 5 * 60 * 1000) {
    await db.collection('admin_sessions').doc(session._id).update({
      data: { status: 'expired' },
    })
    return { errCode: 0, status: 'expired' }
  }

  return { errCode: 0, status: 'pending' }
}

async function confirmScene(event) {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID
  const { scene } = event

  if (!scene) return { errCode: 400, errMsg: 'Missing scene' }

  const { data: admins } = await db.collection('admin_users')
    .where({ openid })
    .limit(1)
    .get()

  if (admins.length === 0) {
    return { errCode: 403, errMsg: '非管理员账号' }
  }

  const { data: sessions } = await db.collection('admin_sessions')
    .where({ scene, status: 'pending' })
    .limit(1)
    .get()

  if (sessions.length === 0) {
    return { errCode: 404, errMsg: '登录请求不存在或已过期' }
  }

  const token = generateId()
  await db.collection('admin_sessions').doc(sessions[0]._id).update({
    data: { status: 'confirmed', openid, token, confirmedAt: new Date() },
  })

  return { errCode: 0, msg: '登录确认成功' }
}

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

async function directLogin() {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID

  const { data: admins } = await db.collection('admin_users')
    .where({ openid })
    .limit(1)
    .get()

  if (admins.length === 0) {
    return { errCode: 403, errMsg: '非管理员账号' }
  }

  const token = generateId()
  await db.collection('admin_sessions').add({
    data: { scene: 'direct_' + generateId(), status: 'confirmed', openid, token, confirmedAt: new Date() },
  })

  return { errCode: 0, token }
}

exports.main = async (event, context) => {
  const { action } = event

  switch (action) {
    case 'createScene': return createScene()
    case 'checkScene': return checkScene(event)
    case 'confirmScene': return confirmScene(event)
    case 'directLogin': return directLogin()
    case 'checkAdmin': {
      const wxContext = cloud.getWXContext()
      const openid = wxContext.OPENID
      const { data: admins } = await db.collection('admin_users').where({ openid }).limit(1).get()
      return { errCode: 0, isAdmin: admins.length > 0 }
    }
    case 'validateToken': {
      const token = event.token || (event.headers && event.headers['x-admin-token'])
      const openid = await validateToken(token)
      return openid ? { errCode: 0, openid } : { errCode: 401, errMsg: 'Unauthorized' }
    }
    default: return { errCode: 400, errMsg: 'Unknown action' }
  }
}

exports.validateToken = validateToken
