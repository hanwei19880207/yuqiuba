const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

exports.main = async (event) => {
  const { outTradeNo, resultCode, returnCode, transactionId } = event

  if (returnCode !== 'SUCCESS' || resultCode !== 'SUCCESS') {
    return { errcode: 0, errmsg: 'SUCCESS' }
  }

  const { data: orders } = await db.collection('orders').where({ outTradeNo }).get()
  if (orders.length === 0) return { errcode: 0, errmsg: 'SUCCESS' }

  const order = orders[0]
  if (order.status === 'paid') return { errcode: 0, errmsg: 'SUCCESS' }

  await db.collection('orders').doc(order._id).update({
    data: { status: 'paid', transactionId, paidAt: db.serverDate() },
  })

  if (order.type === 'host_pay' && order.matchData) {
    const matchData = {
      ...order.matchData,
      paymentRequired: true,
      hostOrderId: order._id,
      perPersonFee: Math.round(order.venueFee / (order.matchData.spots?.total || 4)),
      paidCount: 0,
      createdAt: db.serverDate(),
    }
    delete matchData.venuePrice
    matchData.venuePrice = order.matchData.venuePrice

    const { _id: matchId } = await db.collection('matches').add({ data: matchData })

    await db.collection('orders').doc(order._id).update({ data: { matchId } })

    if (order.slotRef && order.slotRef.venueId && order.slotRef.courtId && order.slotRef.date && order.slotRef.startTime && order.slotRef.endTime) {
      try {
        await db.collection('venue_bookings').add({
          data: {
            venueId: order.slotRef.venueId,
            courtId: order.slotRef.courtId,
            date: order.slotRef.date,
            startTime: order.slotRef.startTime,
            endTime: order.slotRef.endTime,
            price: Number(order.slotRef.price) || 0,
            matchId,
            bookedByOpenid: order.userId,
            status: 'confirmed',
            createdAt: db.serverDate(),
          },
        })
      } catch (e) {}
    }
  }

  if (order.type === 'join_pay') {
    const { matchId, userId } = order
    const userInfo = await db.collection('users').where({ _openid: userId }).get()
    const user = userInfo.data[0] || {}

    const participant = {
      id: userId,
      openid: userId,
      name: user.nickName || '球友',
      avatar: user.avatarUrl || '',
      level: user.level || '',
    }

    await db.collection('matches').doc(matchId).update({
      data: {
        'spots.current': _.inc(1),
        participants: _.push({ each: [participant] }),
        paidCount: _.inc(1),
      },
    })

    await db.collection('user_actions').add({
      data: { type: 'join', targetId: matchId, _openid: userId, createdAt: db.serverDate() },
    })

    const { data: match } = await db.collection('matches').doc(matchId).get()
    if (match && match.hostOpenid) {
      const shareAmount = order.venueFee
      const { data: wallets } = await db.collection('wallet').where({ openid: match.hostOpenid }).get()
      if (wallets.length === 0) {
        await db.collection('wallet').add({
          data: { openid: match.hostOpenid, balance: shareAmount, totalEarned: shareAmount, totalWithdrawn: 0, updatedAt: db.serverDate() },
        })
      } else {
        await db.collection('wallet').doc(wallets[0]._id).update({
          data: { balance: _.inc(shareAmount), totalEarned: _.inc(shareAmount), updatedAt: db.serverDate() },
        })
      }
    }
  }

  return { errcode: 0, errmsg: 'SUCCESS' }
}
