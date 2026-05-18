import { useState, useEffect } from 'react'
import Taro from '@tarojs/taro'
import { View, Text } from '@tarojs/components'
import { getWalletInfo, getMyOrders } from '../../services/payment'
import { isLoggedIn } from '../../services/user'
import './index.scss'
import { useSharePage } from '../../services/share'

export default function Wallet() {
  useSharePage(() => ({ title: '来拼球 · 找球友 / 订场馆 / 约一场', path: '/pages/wallet/index' }))

  const [wallet, setWallet] = useState({ balance: 0, totalEarned: 0, totalWithdrawn: 0 })
  const [orders, setOrders] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!isLoggedIn()) {
      Taro.showToast({ title: '请先登录', icon: 'none' })
      Taro.navigateBack()
      return
    }
    loadData()
  }, [])

  const loadData = async () => {
    try {
      const [w, o] = await Promise.all([getWalletInfo(), getMyOrders()])
      setWallet(w)
      setOrders(o)
    } catch {}
    setLoading(false)
  }

  const statusText = (status: string) => {
    switch (status) {
      case 'paid': return '已支付'
      case 'refunded': return '已退款'
      case 'pending': return '待支付'
      default: return status
    }
  }

  const statusColor = (status: string) => {
    switch (status) {
      case 'paid': return '#2D6A4F'
      case 'refunded': return '#E63946'
      case 'pending': return '#9A8C98'
      default: return '#4A4E69'
    }
  }

  return (
    <View className="wallet">
      {loading ? (
        <View className="wallet__loading"><Text>加载中...</Text></View>
      ) : (
        <>
          <View className="wallet__card">
            <Text className="wallet__card-label">可用余额</Text>
            <View className="wallet__card-amount">
              <Text className="amount-symbol">¥</Text>
              <Text className="amount-value">{(wallet.balance / 100).toFixed(2)}</Text>
            </View>
            <View className="wallet__card-stats">
              <View className="stat">
                <Text className="stat-value">¥{(wallet.totalEarned / 100).toFixed(2)}</Text>
                <Text className="stat-label">累计收入</Text>
              </View>
              <View className="stat">
                <Text className="stat-value">¥{(wallet.totalWithdrawn / 100).toFixed(2)}</Text>
                <Text className="stat-label">累计提现</Text>
              </View>
            </View>
          </View>

          <View className="wallet__orders">
            <Text className="wallet__orders-title">交易记录</Text>
            {orders.length === 0 ? (
              <View className="wallet__empty"><Text>暂无交易记录</Text></View>
            ) : (
              orders.map((order, idx) => (
                <View key={order._id || idx} className="order-item">
                  <View className="order-left">
                    <Text className="order-type">{order.type === 'host_pay' ? '发起约球' : '加入约球'}</Text>
                    <Text className="order-time">{order.createdAt ? new Date(order.createdAt).toLocaleDateString() : ''}</Text>
                  </View>
                  <View className="order-right">
                    <Text className="order-amount">-¥{(order.totalFee / 100).toFixed(2)}</Text>
                    <Text className="order-status" style={{ color: statusColor(order.status) }}>{statusText(order.status)}</Text>
                  </View>
                </View>
              ))
            )}
          </View>
        </>
      )}
    </View>
  )
}
