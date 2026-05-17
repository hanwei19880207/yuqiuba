import { useState, useEffect } from 'react'
import Taro from '@tarojs/taro'
import { View, Text, Input, Picker } from '@tarojs/components'
import { isAdminLoggedIn, logout, getAdminToken } from '../../../services/admin-auth'
import { fetchAdminStats, callAdminApi } from '../../../services/admin-api'
import './index.scss'

export default function AdminDashboard() {
  const [stats, setStats] = useState({ users: 0, matches: 0, venues: 0, pendingVenues: 0 })
  const [loading, setLoading] = useState(true)
  const [commType, setCommType] = useState('percent')
  const [commValue, setCommValue] = useState('5')
  const [commSaving, setCommSaving] = useState(false)

  useEffect(() => {
    if (!isAdminLoggedIn()) {
      Taro.redirectTo({ url: '/pages/admin/login/index' })
      return
    }
    loadStats()
    loadCommission()
  }, [])

  const loadStats = async () => {
    try {
      const res = await fetchAdminStats()
      if (res.data) setStats(res.data)
    } catch {}
    setLoading(false)
  }

  const loadCommission = async () => {
    try {
      const res = await callAdminApi('pay-config', { action: 'get' })
      if (res.data) {
        setCommType(res.data.commissionType || 'percent')
        setCommValue(String(res.data.commissionValue || 5))
      }
    } catch {}
  }

  const handleSaveCommission = async () => {
    setCommSaving(true)
    try {
      await callAdminApi('pay-config', { action: 'update', commissionType: commType, commissionValue: Number(commValue) })
      Taro.showToast({ title: '保存成功', icon: 'success' })
    } catch {
      Taro.showToast({ title: '保存失败', icon: 'none' })
    }
    setCommSaving(false)
  }

  const handleLogout = () => {
    logout()
    Taro.redirectTo({ url: '/pages/admin/login/index' })
  }

  const [migrating, setMigrating] = useState(false)
  const handleMigrateSlots = async () => {
    if (migrating) return
    const confirmed = await new Promise<boolean>(resolve => {
      Taro.showModal({
        title: '迁移旧时段数据',
        content: '把旧的 venue_slots 数据导入新的周时段模板和预订记录。已有手工编辑的模板会被跳过，不会覆盖。',
        success: r => resolve(!!r.confirm),
        fail: () => resolve(false),
      })
    })
    if (!confirmed) return
    setMigrating(true)
    try {
      const res = await Taro.cloud.callFunction({
        name: 'venue-schedule',
        data: { action: 'migrateOldSlots', token: getAdminToken() },
      }) as any
      const r = res.result || {}
      if (r.errCode && r.errCode !== 0) {
        Taro.showModal({ title: '迁移失败', content: r.errMsg || '未知错误', showCancel: false })
      } else {
        Taro.showModal({
          title: '迁移完成',
          content: `扫描旧时段 ${r.totalSlotsScanned || 0} 条，处理场馆 ${r.venuesProcessed || 0} 个，新建模板 ${r.templatesCreated || 0} 个，迁移预订 ${r.bookingsCreated || 0} 条。`,
          showCancel: false,
        })
      }
    } catch (e: any) {
      Taro.showModal({ title: '迁移失败', content: e?.errMsg || e?.message || '调用失败', showCancel: false })
    }
    setMigrating(false)
  }

  const statCards = [
    { label: '总用户', value: stats.users, color: '#457B9D' },
    { label: '约球活动', value: stats.matches, color: '#2D6A4F' },
    { label: '场馆总数', value: stats.venues, color: '#1D3557' },
    { label: '待审核', value: stats.pendingVenues, color: '#E63946' },
  ]

  return (
    <View className="admin-dashboard">
      <View className="admin-dashboard__header">
        <Text className="header-title">管理后台</Text>
        <View className="header-logout" onClick={handleLogout}>
          <Text>退出</Text>
        </View>
      </View>

      {loading ? (
        <View className="loading"><Text>加载中...</Text></View>
      ) : (
        <>
          <View className="admin-dashboard__stats">
            {statCards.map(card => (
              <View key={card.label} className="stat-card" style={{ borderLeftColor: card.color }}>
                <Text className="stat-value" style={{ color: card.color }}>{card.value}</Text>
                <Text className="stat-label">{card.label}</Text>
              </View>
            ))}
          </View>

          <View className="admin-dashboard__nav">
            <Text className="nav-title">快捷操作</Text>
            <View className="nav-grid">
              <View className="nav-item" onClick={() => Taro.navigateTo({ url: '/pages/admin/venues/index?status=pending' })}>
                <Text className="nav-icon">📋</Text>
                <Text className="nav-label">待审核场馆</Text>
                {stats.pendingVenues > 0 && (
                  <View className="nav-badge"><Text>{stats.pendingVenues}</Text></View>
                )}
              </View>
              <View className="nav-item" onClick={() => Taro.navigateTo({ url: '/pages/admin/venues/index' })}>
                <Text className="nav-icon">🏟️</Text>
                <Text className="nav-label">全部场馆</Text>
              </View>
            </View>
          </View>

          <View className="admin-dashboard__commission">
            <Text className="nav-title">数据迁移</Text>
            <View className="commission-form">
              <View className={`commission-btn ${migrating ? 'commission-btn--disabled' : ''}`} onClick={migrating ? undefined : handleMigrateSlots}>
                <Text>{migrating ? '迁移中...' : '迁移旧 venue_slots 到新模型'}</Text>
              </View>
            </View>
          </View>

          <View className="admin-dashboard__commission">
            <Text className="nav-title">佣金设置</Text>
            <View className="commission-form">
              <View className="commission-row">
                <Text className="commission-label">模式</Text>
                <Picker mode="selector" range={['按比例', '固定金额']} value={commType === 'percent' ? 0 : 1} onChange={e => setCommType(e.detail.value === 0 ? 'percent' : 'fixed')}>
                  <View className="commission-picker"><Text>{commType === 'percent' ? '按比例' : '固定金额'}</Text></View>
                </Picker>
              </View>
              <View className="commission-row">
                <Text className="commission-label">{commType === 'percent' ? '比例 (%)' : '金额 (分)'}</Text>
                <Input className="commission-input" type="digit" value={commValue} onInput={e => setCommValue(e.detail.value)} />
              </View>
              <View className={`commission-btn ${commSaving ? 'commission-btn--disabled' : ''}`} onClick={commSaving ? undefined : handleSaveCommission}>
                <Text>{commSaving ? '保存中...' : '保存'}</Text>
              </View>
            </View>
          </View>
        </>
      )}
    </View>
  )
}
