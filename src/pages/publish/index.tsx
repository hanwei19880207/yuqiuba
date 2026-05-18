import { useState, useEffect, useRef } from 'react'
import Taro, { useDidShow, getCurrentInstance } from '@tarojs/taro'
import { View, Text, Input, Textarea, Image, Picker, ScrollView } from '@tarojs/components'
import { createMatchWithSlot, updateMatch, fetchMatchById } from '../../services/match'
import { fetchVenueOptions, fetchCourtsByVenueId, fetchSlotsByVenueAndDate } from '../../services/venue'
import { getProfile, isLoggedIn, getOpenid } from '../../services/user'
import { getVenueOptions, getCourtsByVenueId, getSlotsByVenueAndDate } from '../../data/mock'
import { createPayOrder, requestPayment, getCommissionConfig, calcTotalWithCommission } from '../../services/payment'
import type { User, Court, VenueSlot } from '../../types'
import './index.scss'
import { useSharePage } from '../../services/share'

const SPORT_TYPES = ['网球', '羽毛球', '乒乓球']
const LEVELS: Array<'初级' | '中级' | '高级'> = ['初级', '中级', '高级']
const FALLBACK_VENUES = [
  { id: '', name: '国家网球中心' },
  { id: '', name: '光彩体育馆网球场' },
  { id: '', name: '望京南湖网球馆' },
  { id: '', name: '朝阳公园网球中心' },
  { id: '', name: '奥林匹克森林公园网球场' },
  { id: '', name: '其他' },
]

export default function Publish() {
  useSharePage(() => ({ title: '来拼球 · 发起一场约球', path: '/pages/publish/index' }))

  const [title, setTitle] = useState('')
  const [sportType, setSportType] = useState('网球')
  const [level, setLevel] = useState<'初级' | '中级' | '高级'>('中级')
  const [date, setDate] = useState('')
  const [timeStart, setTimeStart] = useState('')
  const [timeEnd, setTimeEnd] = useState('')
  const [maxPlayers, setMaxPlayers] = useState(4)
  const [fee, setFee] = useState('')
  const [description, setDescription] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [image, setImage] = useState('')
  const [user, setUser] = useState<User | null>(null)

  const [venueOptions, setVenueOptions] = useState<Array<{ id: string; name: string }>>([])
  const [selectedVenueId, setSelectedVenueId] = useState('')
  const [selectedVenueName, setSelectedVenueName] = useState('')
  const [courts, setCourts] = useState<Court[]>([])
  const [selectedCourtId, setSelectedCourtId] = useState('')
  const [selectedCourtName, setSelectedCourtName] = useState('')
  const [slots, setSlots] = useState<VenueSlot[]>([])
  const [selectedSlot, setSelectedSlot] = useState<VenueSlot | null>(null)
  const [useCloud, setUseCloud] = useState(true)
  const [commConfig, setCommConfig] = useState<{ commissionType: string; commissionValue: number }>({ commissionType: 'percent', commissionValue: 5 })
  const pendingSlotMatchRef = useRef<{ courtId?: string; start?: string; end?: string } | null>(null)

  // Pull prefill from storage (or URL params on first mount). Called on mount AND every tab show,
  // because switchTab does NOT re-run useEffect — without useDidShow, jumping in from venue-detail
  // after the first visit silently does nothing.
  const applyPrefillFromStorage = (paramsFromRoute?: Record<string, any>) => {
    const storedVenue = Taro.getStorageSync('publish_venue')
    if (!storedVenue && !paramsFromRoute?.venueId) return
    const venueId = paramsFromRoute?.venueId || storedVenue?.venueId
    const venueName = paramsFromRoute?.venueName ? decodeURIComponent(paramsFromRoute.venueName) : storedVenue?.venueName
    const prefilledDate = paramsFromRoute?.date || storedVenue?.date || ''
    const prefilledCourtId = storedVenue?.courtId || ''
    const prefilledSlotStart = storedVenue?.slotStart || ''
    const prefilledSlotEnd = storedVenue?.slotEnd || ''
    if (!venueId) return
    Taro.removeStorageSync('publish_venue')
    setSelectedVenueId(venueId)
    setSelectedVenueName(venueName || '')
    if (prefilledDate) setDate(prefilledDate)
    if (prefilledCourtId) setSelectedCourtId(prefilledCourtId)
    if (prefilledDate && (prefilledSlotStart || prefilledSlotEnd)) {
      pendingSlotMatchRef.current = { courtId: prefilledCourtId, start: prefilledSlotStart, end: prefilledSlotEnd }
    }
    loadCourts(venueId, true)
  }

  useDidShow(() => {
    if (isLoggedIn()) {
      getProfile().then(p => { if (p) setUser(p) })
    }
    applyPrefillFromStorage()
  })

  useEffect(() => {
    fetchVenueOptions()
      .then(data => { if (data.length > 0) setVenueOptions(data); else throw new Error('empty') })
      .catch(() => { setUseCloud(false); setVenueOptions(getVenueOptions()) })

    getCommissionConfig().then(setCommConfig).catch(() => {})

    const params = getCurrentInstance().router?.params
    applyPrefillFromStorage(params)
  }, [])

  // After courts arrive, fill courtName if we pre-selected a courtId from storage
  useEffect(() => {
    if (selectedCourtId && !selectedCourtName) {
      const c = courts.find(x => x.id === selectedCourtId)
      if (c) setSelectedCourtName(c.name)
    }
  }, [courts, selectedCourtId, selectedCourtName])

  // When slots load, if we have a pending slot match from the venue-detail entry, auto-select it
  useEffect(() => {
    const pending = pendingSlotMatchRef.current
    if (!pending || slots.length === 0) return
    const target = slots.find(s =>
      (!pending.courtId || s.courtId === pending.courtId) &&
      (!pending.start || s.startTime === pending.start) &&
      (!pending.end || s.endTime === pending.end)
    )
    if (target) {
      setSelectedSlot(target)
      setTimeStart(target.startTime)
      setTimeEnd(target.endTime)
      pendingSlotMatchRef.current = null
    }
  }, [slots])

  const loadCourts = async (venueId: string, fromInit = false) => {
    try {
      if (useCloud || fromInit) {
        const data = await fetchCourtsByVenueId(venueId)
        if (data.length > 0) { setCourts(data); return }
      }
    } catch {}
    setCourts(getCourtsByVenueId(venueId))
  }

  const loadSlots = async (venueId: string, dateStr: string) => {
    if (!venueId || !dateStr) { setSlots([]); return }
    try {
      if (useCloud) {
        const data = await fetchSlotsByVenueAndDate(venueId, dateStr)
        setSlots(data)
        return
      }
    } catch {}
    setSlots(getSlotsByVenueAndDate(venueId, dateStr).filter(s => s.status === 'available'))
  }

  useEffect(() => {
    if (selectedVenueId && date) loadSlots(selectedVenueId, date)
  }, [selectedVenueId, selectedCourtId, date])

  const handleVenueChange = (e) => {
    const idx = Number(e.detail.value)
    const v = venueOptions[idx]
    if (!v) return
    setSelectedVenueId(v.id)
    setSelectedVenueName(v.name)
    setSelectedCourtId('')
    setSelectedCourtName('')
    setSelectedSlot(null)
    setSlots([])
    setCourts([])
    if (v.id) loadCourts(v.id)
  }

  const handleCourtChange = (e) => {
    const idx = Number(e.detail.value)
    const c = courts[idx]
    if (!c) return
    setSelectedCourtId(c.id)
    setSelectedCourtName(c.name)
    setSelectedSlot(null)
  }

  const handleSlotSelect = (slot: VenueSlot) => {
    setSelectedSlot(slot)
    setTimeStart(slot.startTime)
    setTimeEnd(slot.endTime)
  }

  const handleChooseImage = () => {
    Taro.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => { setImage(res.tempFilePaths[0]) },
    })
  }

  const handleSubmit = async () => {
    if (!isLoggedIn()) {
      Taro.showToast({ title: '请先在"我的"页面登录', icon: 'none' })
      return
    }
    if (!title.trim()) {
      Taro.showToast({ title: '请填写标题', icon: 'none' })
      return
    }
    if (submitting) return
    setSubmitting(true)

    const openid = getOpenid()
    const profile = user || await getProfile()
    const hostName = profile?.name || '球友'
    const hostLevel = profile?.level?.replace('NTRP ', '') || '3.0'
    const hostAvatar = profile?.avatar || '🎾'
    const formatTime = () => {
      if (!date) return '待定'
      const [y, m, d] = date.split('-')
      const dateStr = `${parseInt(m)}月${parseInt(d)}日`
      if (!timeStart) return dateStr
      return `${dateStr} ${timeStart}${timeEnd ? '-' + timeEnd : ''}`
    }
    const timeStr = formatTime()

    let uploadedImage = ''
    const isRemoteImage = image && (image.startsWith('cloud://') || image.startsWith('https://'))
    if (image) {
      if (isRemoteImage) {
        uploadedImage = image
      } else {
        try {
          const ext = (image.split('.').pop() || 'jpg').split('?')[0].slice(0, 5)
          const cloudPath = `match-images/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
          const uploadRes = await Taro.cloud.uploadFile({ cloudPath, filePath: image })
          if (!uploadRes.fileID) throw new Error('上传未返回 fileID')
          uploadedImage = uploadRes.fileID
        } catch (e: any) {
          Taro.showToast({ title: '图片上传失败：' + (e?.errMsg || e?.message || '').slice(0, 20), icon: 'none' })
          setSubmitting(false)
          return
        }
      }
    }

    const matchData = {
      image: uploadedImage,
      title: title.trim(),
      level,
      host: hostName,
      hostLevel,
      hostAvatar,
      hostOpenid: openid,
      location: selectedVenueName || '待定',
      time: timeStr,
      spots: { current: 1, total: maxPlayers },
      fee: Number(fee) || 0,
      tags: [sportType, level],
      description,
      participants: [{ id: openid, name: hostName, avatar: hostAvatar, level: hostLevel, openid }],
      venueId: selectedVenueId || undefined,
      courtId: selectedCourtId || undefined,
      venueName: selectedVenueName || undefined,
      courtName: selectedCourtName || undefined,
      slotDate: date || undefined,
      slotTime: selectedSlot ? `${selectedSlot.startTime}-${selectedSlot.endTime}` : undefined,
      slotStart: selectedSlot?.startTime,
      slotEnd: selectedSlot?.endTime,
      venuePrice: selectedSlot?.price || undefined,
    }

    try {
      const slotRef = selectedSlot ? {
        venueId: selectedVenueId,
        courtId: selectedCourtId || selectedSlot.courtId,
        date: date,
        startTime: selectedSlot.startTime,
        endTime: selectedSlot.endTime,
        price: selectedSlot.price,
      } : undefined
      await createMatchWithSlot(matchData as any, slotRef)
      resetForm()
      setSubmitting(false)
      Taro.showToast({ title: '发布成功！', icon: 'success' })
      setTimeout(() => {
        Taro.switchTab({ url: '/pages/match/index' })
      }, 800)
      return
    } catch (e: any) {
      const msg = e?.errMsg || e?.message || '发布失败，请重试'
      Taro.showModal({ title: '发布失败', content: msg.slice(0, 80), showCancel: false })
    }
    setSubmitting(false)
  }

  const resetForm = () => {
    setTitle(''); setDate(''); setTimeStart(''); setTimeEnd('')
    setFee(''); setDescription(''); setMaxPlayers(4); setImage('')
    setSelectedVenueId(''); setSelectedVenueName(''); setSelectedCourtId('')
    setSelectedCourtName(''); setSelectedSlot(null); setSlots([]); setCourts([])
  }

  const filteredSlots = selectedCourtId
    ? slots.filter(s => s.courtId === selectedCourtId)
    : slots

  return (
    <View className="publish">
      <View className="form-section">
        <Text className="form-label">封面图片</Text>
        <View className="image-picker" onClick={handleChooseImage}>
          {image ? (
            <Image className="preview-image" src={image} mode="aspectFill" />
          ) : (
            <View className="image-placeholder">
              <Text className="placeholder-icon">📷</Text>
              <Text className="placeholder-text">点击上传</Text>
            </View>
          )}
        </View>
      </View>

      <View className="form-section">
        <Text className="form-label">约球标题</Text>
        <Input className="form-input" placeholder="例：周六下午约球，中级水平" value={title} onInput={(e) => setTitle(e.detail.value)} />
      </View>

      <View className="form-section">
        <Text className="form-label">运动类型</Text>
        <View className="type-chips">
          {SPORT_TYPES.map(type => (
            <View key={type} className={`type-chip ${sportType === type ? 'type-chip--active' : ''}`} onClick={() => setSportType(type)}>
              <Text>{type}</Text>
            </View>
          ))}
        </View>
      </View>

      <View className="form-section">
        <Text className="form-label">水平要求</Text>
        <View className="type-chips">
          {LEVELS.map(lv => (
            <View key={lv} className={`type-chip ${level === lv ? 'type-chip--active' : ''}`} onClick={() => setLevel(lv)}>
              <Text>{lv}</Text>
            </View>
          ))}
        </View>
      </View>

      <View className="form-section">
        <Text className="form-label">场馆</Text>
        <Picker mode="selector" range={venueOptions.map(v => v.name)} onChange={handleVenueChange}>
          <View className="form-picker">
            <Text className={`picker-text ${selectedVenueName ? 'picker-text--selected' : ''}`}>{selectedVenueName || '选择场馆'}</Text>
          </View>
        </Picker>
      </View>

      {courts.length > 0 && (
        <View className="form-section">
          <Text className="form-label">场地</Text>
          <Picker mode="selector" range={courts.map(c => `${c.name}${c.surface ? ' · ' + c.surface : ''}${c.indoor ? ' · 室内' : ''}`)} onChange={handleCourtChange}>
            <View className="form-picker">
              <Text className={`picker-text ${selectedCourtName ? 'picker-text--selected' : ''}`}>{selectedCourtName || '选择场地'}</Text>
            </View>
          </Picker>
        </View>
      )}

      <View className="form-section">
        <Text className="form-label">日期</Text>
        <Picker mode="date" onChange={(e) => setDate(e.detail.value)}>
          <View className="form-picker">
            <Text className={`picker-text ${date ? 'picker-text--selected' : ''}`}>{date || '选择日期'}</Text>
          </View>
        </Picker>
      </View>

      {filteredSlots.length > 0 && (
        <View className="form-section">
          <Text className="form-label">可用时段</Text>
          <ScrollView scrollX className="slot-scroll">
            <View className="slot-chips">
              {filteredSlots.map(slot => (
                <View
                  key={slot.id}
                  className={`slot-chip ${selectedSlot?.id === slot.id ? 'slot-chip--active' : ''}`}
                  onClick={() => handleSlotSelect(slot)}
                >
                  <Text className="slot-time">{slot.startTime}-{slot.endTime}</Text>
                  <Text className="slot-price">¥{slot.price}</Text>
                </View>
              ))}
            </View>
          </ScrollView>
          {selectedSlot && (
            <View className="slot-info">
              <Text className="slot-info-text">场地费 ¥{selectedSlot.price}，{maxPlayers}人分摊约 ¥{Math.ceil(selectedSlot.price / maxPlayers)}/人</Text>
              {(() => {
                const { total, commission } = calcTotalWithCommission(selectedSlot.price, commConfig)
                return <Text className="slot-info-text slot-info-fee">含服务费 ¥{(commission / 100).toFixed(2)}，合计支付 ¥{(total / 100).toFixed(2)}</Text>
              })()}
            </View>
          )}
        </View>
      )}

      {filteredSlots.length === 0 && (
        <View className="form-section">
          <Text className="form-label">时间</Text>
          <View className="time-row">
            <Picker mode="time" onChange={(e) => setTimeStart(e.detail.value)}>
              <View className="form-picker form-picker--half">
                <Text className={`picker-text ${timeStart ? 'picker-text--selected' : ''}`}>{timeStart || '开始时间'}</Text>
              </View>
            </Picker>
            <Text className="time-sep">至</Text>
            <Picker mode="time" onChange={(e) => setTimeEnd(e.detail.value)}>
              <View className="form-picker form-picker--half">
                <Text className={`picker-text ${timeEnd ? 'picker-text--selected' : ''}`}>{timeEnd || '结束时间'}</Text>
              </View>
            </Picker>
          </View>
        </View>
      )}

      <View className="form-section">
        <Text className="form-label">人数</Text>
        <View className="number-row">
          <View className="num-btn" onClick={() => setMaxPlayers(Math.max(2, maxPlayers - 1))}><Text>-</Text></View>
          <Text className="num-value">{maxPlayers}</Text>
          <View className="num-btn" onClick={() => setMaxPlayers(Math.min(10, maxPlayers + 1))}><Text>+</Text></View>
        </View>
      </View>

      {!selectedSlot && (
        <View className="form-section">
          <Text className="form-label">费用（每人）</Text>
          <Input className="form-input" placeholder="¥0 表示免费" type="digit" value={fee} onInput={(e) => setFee(e.detail.value)} />
        </View>
      )}

      <View className="form-section">
        <Text className="form-label">补充说明</Text>
        <Textarea className="form-textarea" placeholder="水平要求、自带装备等..." value={description} onInput={(e) => setDescription(e.detail.value)} />
      </View>

      <View className={`submit-btn ${submitting ? 'submit-btn--disabled' : ''}`} onClick={handleSubmit}>
        <Text>{submitting ? '发布中...' : '发布约球'}</Text>
      </View>
    </View>
  )
}
