import Taro from '@tarojs/taro'

export interface PaySlotRef {
  venueId: string
  courtId: string
  date: string
  startTime: string
  endTime: string
  price: number
}

export async function createPayOrder(type: 'host' | 'join', data: { matchId?: string; matchData?: any; slotRef?: PaySlotRef }) {
  const res = await Taro.cloud.callFunction({
    name: 'pay-create-order',
    data: { type, ...data },
  }) as any
  const result = res.result
  if (result.errCode && result.errCode !== 0) {
    throw new Error(result.errMsg || '创建订单失败')
  }
  return result
}

export async function requestPayment(payment: any): Promise<boolean> {
  try {
    await Taro.requestPayment({
      timeStamp: payment.timeStamp,
      nonceStr: payment.nonceStr,
      package: payment.package,
      signType: payment.signType || 'MD5',
      paySign: payment.paySign,
    })
    return true
  } catch {
    return false
  }
}

export async function refundOrder(orderId: string, reason?: string) {
  const res = await Taro.cloud.callFunction({
    name: 'pay-refund',
    data: { orderId, reason },
  }) as any
  return res.result
}

export async function getCommissionConfig() {
  const res = await Taro.cloud.callFunction({
    name: 'pay-config',
    data: { action: 'get_public' },
  }) as any
  return res.result?.data || { commissionType: 'percent', commissionValue: 5 }
}

export function calcTotalWithCommission(baseFee: number, config: { commissionType: string; commissionValue: number }): { total: number; commission: number } {
  const baseInFen = Math.round(baseFee * 100)
  let commission: number
  if (config.commissionType === 'percent') {
    commission = Math.ceil(baseInFen * config.commissionValue / 100)
  } else {
    commission = config.commissionValue
  }
  return { total: baseInFen + commission, commission }
}

export async function getMyOrders(): Promise<any[]> {
  const res = await Taro.cloud.callFunction({
    name: 'pay-create-order',
    data: { type: 'query' },
  }) as any
  return res.result?.data || []
}

export async function getWalletInfo() {
  const res = await Taro.cloud.callFunction({
    name: 'pay-config',
    data: { action: 'get_wallet' },
  }) as any
  return res.result?.data || { balance: 0, totalEarned: 0, totalWithdrawn: 0 }
}
