import { useState, useEffect } from 'react'
import Taro, { getCurrentInstance } from '@tarojs/taro'
import { View, Text, Image, Input, Picker } from '@tarojs/components'
import { isAdminLoggedIn } from '../../../services/admin-auth'
import {
  fetchAdminVenue, approveVenue, rejectVenue,
  fetchAdminCourts, addAdminCourt, deleteAdminCourt,
  generateAdminSlots, fetchAdminSlots, dedupeAdminSlots,
} from '../../../services/admin-api'
import type { Venue, Court, VenueSlot } from '../../../types'
import './index.scss'

const SURFACE_OPTIONS = ['硬地', '红土', '草地', '地毯']

export default function AdminVenueDetail() {
  const [venue, setVenue] = useState<Venue | null>(null)
  const [loading, setLoading] = useState(true)
  const [courts, setCourts] = useState<Court[]>([])
  const [slots, setSlots] = useState<VenueSlot[]>([])

  const [rejectReason, setRejectReason] = useState('')
  const [showReject, setShowReject] = useState(false)

  const [courtName, setCourtName] = useState('')
  const [courtSurface, setCourtSurface] = useState('硬地')
  const [courtIndoor, setCourtIndoor] = useState(false)

  const [slotStartDate, setSlotStartDate] = useState('')
  const [slotEndDate, setSlotEndDate] = useState('')
  const [slotPrice, setSlotPrice] = useState('')
  const [slotTimes, setSlotTimes] = useState([{ start: '08:00', end: '10:00' }])
  const [slotCourtId, setSlotCourtId] = useState('')
  const [genSubmitting, setGenSubmitting] = useState(false)
  const [dedupeSubmitting, setDedupeSubmitting] = useState(false)

  const venueId = getCurrentInstance().router?.params.venueId || ''

  useEffect(() => {
    if (!isAdminLoggedIn()) {
      Taro.redirectTo({ url: '/pages/admin/login/index' })
      return
    }
    loadVenue()
  }, [])

  const loadVenue = async () => {
    setLoading(true)
    try {
      const res = await fetchAdminVenue(venueId)
      setVenue(res.data || null)
      const courtsRes = await fetchAdminCourts(venueId)
      setCourts(courtsRes.data || [])
      const slotsRes = await fetchAdminSlots(venueId)
      setSlots(slotsRes.data || [])
    } catch {}
    setLoading(false)
  }

  const handleApprove = async () => {
    try {
      await approveVenue(venueId)
      Taro.showToast({ title: '已通过', icon: 'success' })
      loadVenue()
    } catch {
      Taro.showToast({ title: '操作失败', icon: 'none' })
    }
  }

  const handleReject = async () => {
    if (!rejectReason.trim()) {
      Taro.showToast({ title: '请填写拒绝原因', icon: 'none' })
      return
    }
    try {
      await rejectVenue(venueId, rejectReason)
      Taro.showToast({ title: '已拒绝', icon: 'success' })
      setShowReject(false)
      setRejectReason('')
      loadVenue()
    } catch {
      Taro.showToast({ title: '操作失败', icon: 'none' })
    }
  }

  const handleAddCourt = async () => {
    if (!courtName.trim()) {
      Taro.showToast({ title: '请输入场地名称', icon: 'none' })
      return
    }
    try {
      await addAdminCourt(venueId, courtName, courtSurface, courtIndoor, courts.length + 1)
      Taro.showToast({ title: '已添加', icon: 'success' })
      setCourtName('')
      const res = await fetchAdminCourts(venueId)
      setCourts(res.data || [])
    } catch {
      Taro.showToast({ title: '添加失败', icon: 'none' })
    }
  }

  const handleDeleteCourt = async (courtId: string) => {
    try {
      await deleteAdminCourt(courtId)
      setCourts(prev => prev.filter(c => c.id !== courtId))
      Taro.showToast({ title: '已删除', icon: 'success' })
    } catch {
      Taro.showToast({ title: '删除失败', icon: 'none' })
    }
  }

  const handleGenSlots = async () => {
    if (genSubmitting) return
    if (!slotCourtId || !slotStartDate || !slotEndDate || !slotPrice) {
      Taro.showToast({ title: '请填写完整', icon: 'none' })
      return
    }
    const priceNum = Number(slotPrice)
    if (!priceNum || priceNum <= 0) {
      Taro.showToast({ title: '价格必须大于 0', icon: 'none' })
      return
    }
    if (slotStartDate > slotEndDate) {
      Taro.showToast({ title: '开始日期不能晚于结束日期', icon: 'none' })
      return
    }
    const days = Math.floor((new Date(slotEndDate).getTime() - new Date(slotStartDate).getTime()) / (24 * 3600 * 1000)) + 1
    const total = days * slotTimes.length
    const confirmed = await new Promise<boolean>(resolve => {
      Taro.showModal({
        title: '确认生成',
        content: `将为 ${slotStartDate} ~ ${slotEndDate} 共 ${days} 天 × ${slotTimes.length} 个时段（最多 ${total} 条）生成时段。已存在的会自动跳过。`,
        success: r => resolve(!!r.confirm),
        fail: () => resolve(false),
      })
    })
    if (!confirmed) return

    setGenSubmitting(true)
    const court = courts.find(c => c.id === slotCourtId)
    try {
      const res = await generateAdminSlots(
        venueId, slotCourtId, court?.name || '',
        slotStartDate, slotEndDate, slotTimes, priceNum
      )
      const created = res?.created ?? res?.count ?? 0
      const skipped = res?.skipped ?? 0
      Taro.showToast({ title: `新增 ${created} 个${skipped ? `, 跳过 ${skipped}` : ''}`, icon: 'success' })
      const listRes = await fetchAdminSlots(venueId)
      setSlots(listRes.data || [])
    } catch (err: any) {
      const msg = err?.errMsg || err?.message || '生成失败'
      Taro.showModal({ title: '生成失败', content: msg, showCancel: false })
    } finally {
      setGenSubmitting(false)
    }
  }

  const handleDedupeSlots = async () => {
    if (dedupeSubmitting) return
    const confirmed = await new Promise<boolean>(resolve => {
      Taro.showModal({
        title: '清理重复时段',
        content: '将合并 (场地+日期+开始+结束) 完全相同的时段，已被约球锁定的会保留。',
        success: r => resolve(!!r.confirm),
        fail: () => resolve(false),
      })
    })
    if (!confirmed) return

    setDedupeSubmitting(true)
    try {
      const res = await dedupeAdminSlots(venueId)
      Taro.showModal({ title: '清理完成', content: `共扫描 ${res?.total || 0} 条，删除重复 ${res?.removed || 0} 条`, showCancel: false })
      const listRes = await fetchAdminSlots(venueId)
      setSlots(listRes.data || [])
    } catch (err: any) {
      Taro.showModal({ title: '清理失败', content: err?.errMsg || err?.message || '清理失败', showCancel: false })
    } finally {
      setDedupeSubmitting(false)
    }
  }

  const updateSlotTime = (idx: number, field: 'start' | 'end', val: string) => {
    setSlotTimes(prev => prev.map((t, i) => i === idx ? { ...t, [field]: val } : t))
  }

  const addSlotTime = () => setSlotTimes(prev => [...prev, { start: '08:00', end: '10:00' }])
  const removeSlotTime = (idx: number) => setSlotTimes(prev => prev.filter((_, i) => i !== idx))

  const STATUS_TEXT: Record<string, string> = { pending: '待审核', approved: '已通过', rejected: '已拒绝' }
  const STATUS_CLS: Record<string, string> = { pending: 'status--pending', approved: 'status--approved', rejected: 'status--rejected' }

  if (loading) return <View className="admin-venue-detail"><View className="loading"><Text>加载中...</Text></View></View>
  if (!venue) return <View className="admin-venue-detail"><View className="loading"><Text>场馆不存在</Text></View></View>

  return (
    <View className="admin-venue-detail">
      {/* Venue Info */}
      <View className="section">
        {venue.image && <Image className="venue-image" src={venue.image} mode="aspectFill" />}
        <View className="section__body">
          <View className="venue-header">
            <Text className="venue-name">{venue.name}</Text>
            <View className={`venue-status ${STATUS_CLS[venue.status || 'pending']}`}>
              <Text>{STATUS_TEXT[venue.status || 'pending']}</Text>
            </View>
          </View>
          {venue.address && <Text className="info-row">📍 {venue.address}</Text>}
          {venue.phone && <Text className="info-row">📞 {venue.phone}</Text>}
          {venue.contactPerson && <Text className="info-row">👤 {venue.contactPerson}</Text>}
          {venue.openHours && <Text className="info-row">🕐 {venue.openHours}</Text>}
          {venue.price !== undefined && <Text className="info-row">💰 ¥{venue.price}/小时</Text>}
          {venue.description && <Text className="info-desc">{venue.description}</Text>}
          {venue.tags && venue.tags.length > 0 && (
            <View className="tag-row">
              {venue.tags.map(t => <Text key={t} className="tag">{t}</Text>)}
            </View>
          )}
          {venue.facilities && venue.facilities.length > 0 && (
            <View className="tag-row">
              {venue.facilities.map(f => <Text key={f} className="facility">{f}</Text>)}
            </View>
          )}
          {venue.rejectReason && (
            <View className="reject-banner">
              <Text className="reject-banner__text">拒绝原因: {venue.rejectReason}</Text>
            </View>
          )}
        </View>
      </View>

      {/* Review Actions */}
      {venue.status === 'pending' && (
        <View className="section">
          <Text className="section__title">审核操作</Text>
          <View className="action-row">
            <View className="btn btn--approve" onClick={handleApprove}><Text>通过</Text></View>
            <View className="btn btn--reject" onClick={() => setShowReject(!showReject)}>
              <Text>拒绝</Text>
            </View>
          </View>
          {showReject && (
            <View className="reject-form">
              <Input
                className="reject-input"
                placeholder="请输入拒绝原因"
                value={rejectReason}
                onInput={e => setRejectReason(e.detail.value)}
              />
              <View className="btn btn--confirm" onClick={handleReject}><Text>确认拒绝</Text></View>
            </View>
          )}
        </View>
      )}

      {/* Court Management */}
      <View className="section">
        <Text className="section__title">场地管理 ({courts.length})</Text>
        {courts.map(court => (
          <View key={court.id} className="court-item">
            <View className="court-item__info">
              <Text className="court-item__name">{court.name}</Text>
              <Text className="court-item__meta">{court.surface} · {court.indoor ? '室内' : '室外'}</Text>
            </View>
            <View className="btn btn--sm btn--danger" onClick={() => handleDeleteCourt(court.id)}>
              <Text>删除</Text>
            </View>
          </View>
        ))}
        <View className="add-court">
          <Input
            className="add-court__input"
            placeholder="场地名称"
            value={courtName}
            onInput={e => setCourtName(e.detail.value)}
          />
          <Picker mode="selector" range={SURFACE_OPTIONS} onChange={e => setCourtSurface(SURFACE_OPTIONS[e.detail.value as number])}>
            <View className="add-court__picker"><Text>{courtSurface}</Text></View>
          </Picker>
          <View className={`add-court__toggle ${courtIndoor ? 'add-court__toggle--on' : ''}`} onClick={() => setCourtIndoor(!courtIndoor)}>
            <Text>{courtIndoor ? '室内' : '室外'}</Text>
          </View>
          <View className="btn btn--sm btn--primary" onClick={handleAddCourt}><Text>添加</Text></View>
        </View>
      </View>

      {/* Slot Generation */}
      <View className="section">
        <Text className="section__title">时段生成</Text>
        <View className="form-row">
          <Text className="form-label">场地</Text>
          <Picker
            mode="selector"
            range={courts.map(c => c.name)}
            onChange={e => setSlotCourtId(courts[e.detail.value as number]?.id || '')}
          >
            <View className="form-picker">
              <Text>{courts.find(c => c.id === slotCourtId)?.name || '选择场地'}</Text>
            </View>
          </Picker>
        </View>
        <View className="form-row">
          <Text className="form-label">开始日期</Text>
          <Picker mode="date" onChange={e => setSlotStartDate(e.detail.value)}>
            <View className="form-picker"><Text>{slotStartDate || '选择日期'}</Text></View>
          </Picker>
        </View>
        <View className="form-row">
          <Text className="form-label">结束日期</Text>
          <Picker mode="date" onChange={e => setSlotEndDate(e.detail.value)}>
            <View className="form-picker"><Text>{slotEndDate || '选择日期'}</Text></View>
          </Picker>
        </View>
        <View className="form-row">
          <Text className="form-label">价格 (元)</Text>
          <Input
            className="form-input"
            type="number"
            placeholder="每时段价格"
            value={slotPrice}
            onInput={e => setSlotPrice(e.detail.value)}
          />
        </View>
        <View className="time-slots">
          <Text className="form-label">时间段</Text>
          {slotTimes.map((t, idx) => (
            <View key={idx} className="time-slot-row">
              <Picker mode="time" value={t.start} onChange={e => updateSlotTime(idx, 'start', e.detail.value)}>
                <View className="time-picker"><Text>{t.start}</Text></View>
              </Picker>
              <Text className="time-sep">~</Text>
              <Picker mode="time" value={t.end} onChange={e => updateSlotTime(idx, 'end', e.detail.value)}>
                <View className="time-picker"><Text>{t.end}</Text></View>
              </Picker>
              {slotTimes.length > 1 && (
                <View className="btn btn--sm btn--danger" onClick={() => removeSlotTime(idx)}><Text>删</Text></View>
              )}
            </View>
          ))}
          <View className="btn btn--sm btn--outline" onClick={addSlotTime}><Text>+ 添加时段</Text></View>
        </View>
        <View className={`btn btn--primary btn--block ${genSubmitting ? 'btn--disabled' : ''}`} onClick={handleGenSlots}>
          <Text>{genSubmitting ? '生成中...' : '批量生成'}</Text>
        </View>
      </View>

      {/* Existing Slots */}
      {slots.length > 0 && (
        <View className="section">
          <View className="section__header-row">
            <Text className="section__title">已有时段 ({slots.length})</Text>
            <View className={`btn btn--sm btn--outline ${dedupeSubmitting ? 'btn--disabled' : ''}`} onClick={handleDedupeSlots}>
              <Text>{dedupeSubmitting ? '清理中...' : '清理重复'}</Text>
            </View>
          </View>
          <View className="slot-list">
            {slots.slice(0, 50).map(s => (
              <View key={s.id} className={`slot-tag slot-tag--${s.status}`}>
                <Text>{s.courtName} {s.date} {s.startTime}-{s.endTime} ¥{s.price}</Text>
              </View>
            ))}
            {slots.length > 50 && <Text className="slot-more">还有 {slots.length - 50} 个时段...</Text>}
          </View>
        </View>
      )}
    </View>
  )
}
