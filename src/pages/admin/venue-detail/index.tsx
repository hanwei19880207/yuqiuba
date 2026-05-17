import { useState, useEffect } from 'react'
import Taro, { getCurrentInstance } from '@tarojs/taro'
import { View, Text, Image, Input, Picker } from '@tarojs/components'
import { isAdminLoggedIn, getAdminToken } from '../../../services/admin-auth'
import {
  fetchAdminVenue, approveVenue, rejectVenue,
  fetchAdminCourts, addAdminCourt, deleteAdminCourt,
} from '../../../services/admin-api'
import {
  fetchVenueScheduleTemplate, saveVenueScheduleTemplate,
  addVenueClosure, removeVenueClosure,
  type CourtSchedule, type WeeklySlot, type ScheduleTemplate,
} from '../../../services/venue'
import type { Venue, Court } from '../../../types'
import './index.scss'

const SURFACE_OPTIONS = ['硬地', '红土', '草地', '地毯']
const DOW_KEYS: Array<keyof CourtSchedule['weekly']> = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const DOW_LABELS = { mon: '周一', tue: '周二', wed: '周三', thu: '周四', fri: '周五', sat: '周六', sun: '周日' }

function emptyWeekly(): CourtSchedule['weekly'] {
  return { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] }
}

export default function AdminVenueDetail() {
  const [venue, setVenue] = useState<Venue | null>(null)
  const [loading, setLoading] = useState(true)
  const [courts, setCourts] = useState<Court[]>([])

  const [rejectReason, setRejectReason] = useState('')
  const [showReject, setShowReject] = useState(false)

  const [courtName, setCourtName] = useState('')
  const [courtSurface, setCourtSurface] = useState('硬地')
  const [courtIndoor, setCourtIndoor] = useState(false)

  // schedule template state
  const [template, setTemplate] = useState<ScheduleTemplate | null>(null)
  const [activeCourtId, setActiveCourtId] = useState('')
  const [bookableDays, setBookableDays] = useState(14)
  const [closures, setClosures] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [scheduleByCourt, setScheduleByCourt] = useState<Record<string, CourtSchedule['weekly']>>({})

  const venueId = getCurrentInstance().router?.params.venueId || ''

  useEffect(() => {
    if (!isAdminLoggedIn()) {
      Taro.redirectTo({ url: '/pages/admin/login/index' })
      return
    }
    loadAll()
  }, [])

  const loadAll = async () => {
    setLoading(true)
    try {
      const res = await fetchAdminVenue(venueId)
      setVenue(res.data || null)
      const courtsRes = await fetchAdminCourts(venueId)
      const courtList: Court[] = courtsRes.data || []
      setCourts(courtList)
      if (courtList.length > 0 && !activeCourtId) setActiveCourtId(courtList[0].id)
      try {
        const tpl = await fetchVenueScheduleTemplate(venueId)
        setTemplate(tpl)
        setBookableDays(tpl.defaultBookableDays || 14)
        setClosures(tpl.closures || [])
        // index per-court weekly
        const idx: Record<string, CourtSchedule['weekly']> = {}
        for (const c of tpl.courts || []) idx[c.courtId] = c.weekly || emptyWeekly()
        setScheduleByCourt(idx)
      } catch (e: any) {
        // template missing is fine
      }
    } catch (e: any) {
      Taro.showToast({ title: e?.message || '加载失败', icon: 'none' })
    }
    setLoading(false)
  }

  const handleApprove = async () => {
    try {
      await approveVenue(venueId)
      Taro.showToast({ title: '已通过', icon: 'success' })
      loadAll()
    } catch (e: any) {
      Taro.showToast({ title: e?.errMsg || '操作失败', icon: 'none' })
    }
  }

  const handleReject = async () => {
    if (!rejectReason.trim()) { Taro.showToast({ title: '请填写拒绝原因', icon: 'none' }); return }
    try {
      await rejectVenue(venueId, rejectReason)
      Taro.showToast({ title: '已拒绝', icon: 'success' })
      setShowReject(false)
      setRejectReason('')
      loadAll()
    } catch {
      Taro.showToast({ title: '操作失败', icon: 'none' })
    }
  }

  const handleAddCourt = async () => {
    if (!courtName.trim()) { Taro.showToast({ title: '请输入场地名称', icon: 'none' }); return }
    try {
      await addAdminCourt(venueId, courtName, courtSurface, courtIndoor, courts.length + 1)
      Taro.showToast({ title: '已添加', icon: 'success' })
      setCourtName('')
      const res = await fetchAdminCourts(venueId)
      setCourts(res.data || [])
    } catch { Taro.showToast({ title: '添加失败', icon: 'none' }) }
  }

  const handleDeleteCourt = async (courtId: string) => {
    const confirmed = await new Promise<boolean>(resolve => {
      Taro.showModal({
        title: '删除场地',
        content: '删除场地会同时清空该场地的周时段模板。已被约球占用的预订不会删，需先取消相关约球。',
        success: r => resolve(!!r.confirm),
        fail: () => resolve(false),
      })
    })
    if (!confirmed) return
    try {
      await deleteAdminCourt(courtId)
      setCourts(prev => prev.filter(c => c.id !== courtId))
      setScheduleByCourt(prev => {
        const next = { ...prev }
        delete next[courtId]
        return next
      })
      if (activeCourtId === courtId) {
        const remaining = courts.filter(c => c.id !== courtId)
        setActiveCourtId(remaining[0]?.id || '')
      }
      Taro.showToast({ title: '已删除', icon: 'success' })
    } catch { Taro.showToast({ title: '删除失败', icon: 'none' }) }
  }

  // ---------- schedule template editing ----------

  const activeWeekly = (activeCourtId && scheduleByCourt[activeCourtId]) || emptyWeekly()

  const updateWeekly = (dow: keyof CourtSchedule['weekly'], next: WeeklySlot[]) => {
    setScheduleByCourt(prev => ({
      ...prev,
      [activeCourtId]: { ...(prev[activeCourtId] || emptyWeekly()), [dow]: next },
    }))
  }

  const addSlot = (dow: keyof CourtSchedule['weekly']) => {
    const list = (activeWeekly[dow] || []).slice()
    const last = list[list.length - 1]
    const start = last ? last.end : '08:00'
    list.push({ start, end: '10:00', price: 80 })
    updateWeekly(dow, list)
  }

  const updateSlotField = (dow: keyof CourtSchedule['weekly'], idx: number, field: 'start' | 'end' | 'price', val: string) => {
    const list = (activeWeekly[dow] || []).slice()
    if (field === 'price') {
      const n = Number(val)
      list[idx] = { ...list[idx], price: Number.isFinite(n) && n >= 0 ? n : 0 }
    } else {
      list[idx] = { ...list[idx], [field]: val }
    }
    updateWeekly(dow, list)
  }

  const removeSlot = (dow: keyof CourtSchedule['weekly'], idx: number) => {
    const list = (activeWeekly[dow] || []).filter((_, i) => i !== idx)
    updateWeekly(dow, list)
  }

  const copyDayToAll = (dow: keyof CourtSchedule['weekly']) => {
    const src = activeWeekly[dow] || []
    const next: CourtSchedule['weekly'] = { mon: [...src], tue: [...src], wed: [...src], thu: [...src], fri: [...src], sat: [...src], sun: [...src] }
    setScheduleByCourt(prev => ({ ...prev, [activeCourtId]: next }))
    Taro.showToast({ title: `已把${DOW_LABELS[dow]}应用到全周`, icon: 'none' })
  }

  const handleSaveTemplate = async () => {
    if (saving) return
    if (courts.length === 0) { Taro.showToast({ title: '请先添加场地', icon: 'none' }); return }
    setSaving(true)
    const allCourts: CourtSchedule[] = courts.map(c => ({
      courtId: c.id,
      courtName: c.name,
      weekly: scheduleByCourt[c.id] || emptyWeekly(),
    }))
    try {
      await saveVenueScheduleTemplate({
        venueId,
        courts: allCourts,
        closures,
        defaultBookableDays: bookableDays,
        adminToken: getAdminToken(),
      })
      Taro.showToast({ title: '已保存', icon: 'success' })
    } catch (e: any) {
      Taro.showModal({ title: '保存失败', content: e?.errMsg || e?.message || '未知错误', showCancel: false })
    }
    setSaving(false)
  }

  const handleAddClosure = (date: string) => {
    if (!date) return
    addVenueClosure(venueId, date, getAdminToken())
      .then(list => { setClosures(list); Taro.showToast({ title: '已添加', icon: 'success' }) })
      .catch(e => Taro.showToast({ title: e?.errMsg || '添加失败', icon: 'none' }))
  }

  const handleRemoveClosure = (date: string) => {
    removeVenueClosure(venueId, date, getAdminToken())
      .then(list => setClosures(list))
      .catch(e => Taro.showToast({ title: e?.errMsg || '移除失败', icon: 'none' }))
  }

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
            <View className="btn btn--reject" onClick={() => setShowReject(!showReject)}><Text>拒绝</Text></View>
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

      {/* Weekly Schedule Template */}
      <View className="section">
        <Text className="section__title">周时段模板</Text>
        <Text className="section__hint">每周固定开放的时段。保存后用户预订时即时校验，不再"批量生成"。</Text>

        {courts.length === 0 ? (
          <Text className="info-row">请先添加场地，再设置时段</Text>
        ) : (
          <>
            <View className="court-tabs">
              {courts.map(c => (
                <View
                  key={c.id}
                  className={`court-tab ${activeCourtId === c.id ? 'court-tab--active' : ''}`}
                  onClick={() => setActiveCourtId(c.id)}
                >
                  <Text>{c.name}</Text>
                </View>
              ))}
            </View>

            <View className="week-grid">
              {DOW_KEYS.map(dow => {
                const list = activeWeekly[dow] || []
                return (
                  <View key={dow} className="dow-row">
                    <View className="dow-row__head">
                      <Text className="dow-row__label">{DOW_LABELS[dow]}</Text>
                      {list.length > 0 && (
                        <View className="btn btn--xs btn--outline" onClick={() => copyDayToAll(dow)}>
                          <Text>复制到全周</Text>
                        </View>
                      )}
                    </View>
                    <View className="dow-row__body">
                      {list.length === 0 ? (
                        <Text className="dow-row__empty">休息</Text>
                      ) : list.map((slot, idx) => (
                        <View key={idx} className="slot-edit">
                          <Picker mode="time" value={slot.start} onChange={e => updateSlotField(dow, idx, 'start', e.detail.value)}>
                            <View className="slot-edit__time"><Text>{slot.start}</Text></View>
                          </Picker>
                          <Text className="slot-edit__sep">~</Text>
                          <Picker mode="time" value={slot.end} onChange={e => updateSlotField(dow, idx, 'end', e.detail.value)}>
                            <View className="slot-edit__time"><Text>{slot.end}</Text></View>
                          </Picker>
                          <Input
                            className="slot-edit__price"
                            type="digit"
                            placeholder="价格"
                            value={String(slot.price)}
                            onInput={e => updateSlotField(dow, idx, 'price', e.detail.value)}
                          />
                          <View className="slot-edit__remove" onClick={() => removeSlot(dow, idx)}><Text>×</Text></View>
                        </View>
                      ))}
                      <View className="btn btn--xs btn--outline" onClick={() => addSlot(dow)}>
                        <Text>+ 添加时段</Text>
                      </View>
                    </View>
                  </View>
                )
              })}
            </View>

            <View className="form-row">
              <Text className="form-label">提前可订天数</Text>
              <Input
                className="form-input"
                type="number"
                value={String(bookableDays)}
                onInput={e => setBookableDays(Math.min(60, Math.max(1, Number(e.detail.value) || 1)))}
              />
            </View>

            <View className={`btn btn--primary btn--block ${saving ? 'btn--disabled' : ''}`} onClick={handleSaveTemplate}>
              <Text>{saving ? '保存中...' : '保存周时段模板'}</Text>
            </View>
          </>
        )}
      </View>

      {/* Closures */}
      <View className="section">
        <Text className="section__title">关闭日期</Text>
        <Text className="section__hint">节假日 / 装修等暂停开放的日期。用户在这些日期看不到任何可订时段。</Text>
        <Picker mode="date" onChange={e => handleAddClosure(e.detail.value)}>
          <View className="btn btn--outline btn--block"><Text>+ 添加关闭日</Text></View>
        </Picker>
        {closures.length > 0 ? (
          <View className="closure-list">
            {closures.map(d => (
              <View key={d} className="closure-tag">
                <Text>{d}</Text>
                <View className="closure-tag__remove" onClick={() => handleRemoveClosure(d)}><Text>×</Text></View>
              </View>
            ))}
          </View>
        ) : (
          <Text className="info-row">还没有关闭日</Text>
        )}
      </View>
    </View>
  )
}
