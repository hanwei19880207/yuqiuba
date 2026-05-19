const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

// 从云函数环境变量读取，避免硬编码商户号入仓库
const SUB_MCH_ID = process.env.WX_SUB_MCH_ID || ''

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  const { orderId, reason } = event

  if (!SUB_MCH_ID) {
    return { errCode: 500, errMsg: '退款未配置：请在云函数 pay-refund 的环境变量里填 WX_SUB_MCH_ID' }
  }

  const { data: order } = await db.collection('orders').doc(orderId).get()
  if (!order) return { errCode: 404, errMsg: '订单不存在' }
  if (order.status !== 'paid') return { errCode: 400, errMsg: '订单状态不可退款' }
  if (order.userId !== OPENID) return { errCode: 403, errMsg: '无权操作此订单' }

  const outRefundNo = `refund_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  const refundFee = order.venueFee

  try {
    await cloud.cloudPay.refund({
      subMchId: SUB_MCH_ID,
      outTradeNo: order.outTradeNo,
      outRefundNo,
      totalFee: order.totalFee,
      refundFee,
      envId: cloud.DYNAMIC_CURRENT_ENV,
      functionName: 'pay-callback',
    })
  } catch (e) {
    return { errCode: 500, errMsg: '退款请求失败: ' + e.message }
  }

  await db.collection('orders').doc(orderId).update({
    data: { status: 'refunded', refundNo: outRefundNo, refundedAt: db.serverDate(), refundReason: reason || '' },
  })

  if (order.type === 'host_pay' && order.matchId) {
    await db.collection('matches').doc(order.matchId).update({
      data: { status: 'cancelled' },
    })
    try {
      const { data: bookings } = await db.collection('venue_bookings')
        .where({ matchId: order.matchId, status: 'confirmed' }).get()
      for (const b of bookings) {
        await db.collection('venue_bookings').doc(b._id).update({
          data: { status: 'cancelled', cancelledAt: db.serverDate(), cancelReason: 'refunded' },
        })
      }
    } catch (e) {}
  }

  if (order.type === 'join_pay' && order.matchId) {
    await db.collection('matches').doc(order.matchId).update({
      data: {
        'spots.current': _.inc(-1),
        paidCount: _.inc(-1),
      },
    })
  }

  return { errCode: 0, errMsg: '退款成功', refundNo: outRefundNo }
}
