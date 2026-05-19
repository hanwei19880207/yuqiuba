const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

// 从云函数环境变量读取，避免硬编码商户号入仓库
const SUB_MCH_ID = process.env.WX_SUB_MCH_ID || ''

async function getCommissionConfig() {
  const { data } = await db.collection('platform_config').where({ key: 'commission' }).get()
  if (data.length === 0) return { commissionType: 'percent', commissionValue: 5 }
  return data[0]
}

function calcCommission(config, baseFee) {
  if (config.commissionType === 'percent') {
    return Math.ceil(baseFee * config.commissionValue / 100)
  }
  return config.commissionValue
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  const { matchId, type, matchData, slotRef } = event

  if (type === 'query') {
    const { data } = await db.collection('orders')
      .where({ userId: OPENID })
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get()
    return { errCode: 0, data }
  }

  if (!SUB_MCH_ID) {
    return { errCode: 500, errMsg: '支付未配置：请在云函数 pay-create-order 的环境变量里填 WX_SUB_MCH_ID' }
  }

  const config = await getCommissionConfig()

  let venueFee = 0
  let totalFee = 0
  let body = ''

  if (type === 'host') {
    if (!matchData || !matchData.venuePrice) {
      return { errCode: 400, errMsg: '缺少场馆价格信息' }
    }
    venueFee = Math.round(matchData.venuePrice * 100)
    const commission = calcCommission(config, venueFee)
    totalFee = venueFee + commission
    body = `来拼球-发布约球-${matchData.venueName || '场馆预约'}`

    const outTradeNo = `host_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`

    const orderData = {
      matchId: matchId || null,
      userId: OPENID,
      type: 'host_pay',
      outTradeNo,
      totalFee,
      venueFee,
      commissionFee: totalFee - venueFee,
      status: 'pending',
      matchData,
      slotRef: slotRef || null,
      createdAt: db.serverDate(),
    }
    const { _id: orderId } = await db.collection('orders').add({ data: orderData })

    const payResult = await cloud.cloudPay.unifiedOrder({
      body,
      outTradeNo,
      spbillCreateIp: '127.0.0.1',
      subMchId: SUB_MCH_ID,
      totalFee,
      envId: cloud.DYNAMIC_CURRENT_ENV,
      functionName: 'pay-callback',
      tradeType: 'JSAPI',
    })

    return { errCode: 0, payment: payResult.payment, orderId, totalFee, venueFee, commissionFee: totalFee - venueFee }
  }

  if (type === 'join') {
    if (!matchId) return { errCode: 400, errMsg: '缺少matchId' }

    const { data: match } = await db.collection('matches').doc(matchId).get()
    if (!match) return { errCode: 404, errMsg: '活动不存在' }
    if (!match.paymentRequired) return { errCode: 400, errMsg: '该活动不需要线上支付' }

    venueFee = Math.round((match.venuePrice || 0) * 100 / match.spots.total)
    const commission = calcCommission(config, venueFee)
    totalFee = venueFee + commission
    body = `来拼球-加入约球-${match.venueName || match.title}`

    const outTradeNo = `join_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`

    const orderData = {
      matchId,
      userId: OPENID,
      type: 'join_pay',
      outTradeNo,
      totalFee,
      venueFee,
      commissionFee: totalFee - venueFee,
      status: 'pending',
      createdAt: db.serverDate(),
    }
    const { _id: orderId } = await db.collection('orders').add({ data: orderData })

    const payResult = await cloud.cloudPay.unifiedOrder({
      body,
      outTradeNo,
      spbillCreateIp: '127.0.0.1',
      subMchId: SUB_MCH_ID,
      totalFee,
      envId: cloud.DYNAMIC_CURRENT_ENV,
      functionName: 'pay-callback',
      tradeType: 'JSAPI',
    })

    return { errCode: 0, payment: payResult.payment, orderId, totalFee, venueFee, commissionFee: totalFee - venueFee }
  }

  return { errCode: 400, errMsg: '未知类型' }
}
