import { useState, useEffect } from 'react'
import Taro, { getCurrentInstance } from '@tarojs/taro'
import { View, Text, Input, Textarea, Image, Picker, ScrollView } from '@tarojs/components'
import { updateMatch, fetchMatchById, cancelMatchBooking } from '../../services/match'
import { fetchVenueOptions, fetchCourtsByVenueId, fetchSlotsByVenueAndDate, createBooking } from '../../services/venue'
import { getProfile, isLoggedIn } from '../../services/user'
import { resolveCloudFileUrl } from '../../services/cloud-file'
import { getVenueOptions, getCourtsByVenueId, getSlotsByVenueAndDate } from '../../data/mock'
import type { User, Court, VenueSlot } from '../../types'
import './index.scss'

const SPORT_TYPES = ['网球', '羽毛球', '乒乓球']
const LEVELS: Array<'初级' | '中级' | '高级'> = ['初级', '中级', '高级']

export default function EditMatch() {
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
  const [imageFileID, setImageFileID] = useState('')
  const [user, setUser] = useState<User | null>(null)
  const [matchId, setMatchId] = useState('')

  const [venueOptions, setVenueOptions] = useState<Array<{ id: string; name: string }>>([])
  const [selectedVenueId, setSelectedVenueId] = useState('')
  const [selectedVenueName, setSelectedVenueName] = useState('')
  const [courts, setCourts] = useState<Court[]>([])
  const [selectedCourtId, setSelectedCourtId] = useState('')
  const [selectedCourtName, setSelectedCourtName] = useState('')
  const [slots, setSlots] = useState<VenueSlot[]>([])
  const [selectedSlot, setSelectedSlot] = useState<VenueSlot | null>(null)
  const [useCloud, setUseCloud] = useState(true)
  const [originalBookingId, setOriginalBookingId] = useState('')
  const [originalSlot, setOriginalSlot] = useState<{ date?: string; start?: string; end?: string; courtId?: string }>({})

  useEffect(() => {
    if (isLoggedIn()) {
      getProfile().then(p => { if (p) setUser(p) })
    }

    fetchVenueOptions()
      .then(data => { if (data.length > 0) setVenueOptions(data); else throw new Error('empty') })
      .catch(() => { setUseCloud(false); setVenueOptions(getVenueOptions()) })

    const params = getCurrentInstance().router?.params
    const id = params?.matchId
    if (!id) return
    setMatchId(id)

    fetchMatchById(id).then(async data => {
      if (!data) return
      setTitle(data.title || '')
      setLevel(data.level || '中级')
      setDescription(data.description || '')
      setMaxPlayers(data.spots?.total || 4)
      setFee(data.fee ? String(data.fee) : '')
      const raw = data.image || ''
      if (raw.startsWith('cloud://')) {
        setImageFileID(raw)
        const url = await resolveCloudFileUrl(raw)
        setImage(url)
      } else {
        setImage(raw)
        setImageFileID('')
      }
      const tags = data.tags || []
      const st = SPORT_TYPES.find(t => tags.includes(t))
      if (st) setSportType(st)

      if (data.venueId) {
        setSelectedVenueId(data.venueId)
        setSelectedVenueName(data.venueName || data.location || '')
        loadCourts(data.venueId, true)
        if (data.courtId) {
          setSelectedCourtId(data.courtId)
          setSelectedCourtName(data.courtName || '')
        }
        if (data.bookingId) {
          setOriginalBookingId(data.bookingId)
        }
        setOriginalSlot({
          date: data.slotDate,
          start: (data as any).slotStart,
          end: (data as any).slotEnd,
          courtId: data.courtId,
        })
        if (data.slotDate) {
          setDate(data.slotDate)
        } else if (data.time && data.time !== '待定') {
          const parts = data.time.split(' ')
          if (parts[0]) setDate(parts[0])
        }
      } else {
        if (data.location && data.location !== '待定') setSelectedVenueName(data.location)
        if (data.time && data.time !== '待定') {
          const parts = data.time.split(' ')
          if (parts[0]) setDate(parts[0])
          if (parts[1]) {
            const times = parts[1].split('-')
            if (times[0]) setTimeStart(times[0])
            if (times[1]) setTimeEnd(times[1])
          }
        }
      }
    }).catch(() => {})
  }, [])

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
      success: (res) => {
        const path = res.tempFilePaths?.[0]
        if (path) {
          setImage(path)
          setImageFileID('')
        } else {
          Taro.showToast({ title: '未获取到图片', icon: 'none' })
        }
      },
      fail: (err) => {
        const msg = String(err?.errMsg || '')
        if (msg.includes('cancel')) return
        Taro.showToast({ title: '选择失败: ' + msg, icon: 'none' })
      },
    })
  }

  const handleSubmit = async () => {
    if (!title.trim()) {
      Taro.showToast({ title: '请填写标题', icon: 'none' })
      return
    }
    if (submitting) return
    setSubmitting(true)

    const hostName = user?.name || '球友'
    const hostLevel = user?.level?.replace('NTRP ', '') || '3.0'
    const hostAvatar = user?.avatar || '🎾'
    const timeStr = date && timeStart ? `${date} ${timeStart}${timeEnd ? '-' + timeEnd : ''}` : '待定'

    let uploadedImage = imageFileID
    const isRemoteImage = image && (image.startsWith('cloud://') || image.startsWith('https://'))
    const needUploadImage = image && !imageFileID && !isRemoteImage
    if (needUploadImage) {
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
    } else if (!imageFileID && image.startsWith('https://')) {
      uploadedImage = image
    } else if (!image) {
      uploadedImage = ''
    }

    try {
      // Slot changes: did the user pick a different slot?
      const slotChanged = selectedSlot && (
        originalSlot.date !== date ||
        originalSlot.start !== selectedSlot.startTime ||
        originalSlot.end !== selectedSlot.endTime ||
        originalSlot.courtId !== (selectedCourtId || selectedSlot.courtId)
      )
      const slotDropped = !selectedSlot && !!originalBookingId

      let newBookingId = originalBookingId
      if (slotChanged) {
        // Reserve new slot first; if it conflicts we keep the old booking intact.
        try {
          newBookingId = await createBooking({
            venueId: selectedVenueId,
            courtId: selectedCourtId || selectedSlot!.courtId,
            date,
            startTime: selectedSlot!.startTime,
            endTime: selectedSlot!.endTime,
            price: selectedSlot!.price,
          }, matchId)
        } catch (e: any) {
          Taro.showModal({ title: '保存失败', content: e?.errMsg || e?.message || '新时段不可用', showCancel: false })
          setSubmitting(false)
          return
        }
        // Cancel original booking after we have a replacement
        if (originalBookingId) {
          await cancelMatchBooking(matchId).catch(() => {})
        }
      } else if (slotDropped) {
        await cancelMatchBooking(matchId).catch(() => {})
        newBookingId = ''
      }

      await updateMatch(matchId, {
        image: uploadedImage,
        title: title.trim(),
        level,
        host: hostName,
        hostLevel,
        hostAvatar,
        location: selectedVenueName || '待定',
        time: timeStr,
        fee: Number(fee) || 0,
        tags: [sportType, level],
        description,
        'spots.total': maxPlayers,
        venueId: selectedVenueId || undefined,
        courtId: selectedCourtId || undefined,
        bookingId: newBookingId || undefined,
        venueName: selectedVenueName || undefined,
        courtName: selectedCourtName || undefined,
        slotDate: date || undefined,
        slotTime: selectedSlot ? `${selectedSlot.startTime}-${selectedSlot.endTime}` : undefined,
        slotStart: selectedSlot?.startTime,
        slotEnd: selectedSlot?.endTime,
        venuePrice: selectedSlot?.price || undefined,
      })
      Taro.showToast({ title: '修改成功！', icon: 'success' })
      setTimeout(() => Taro.navigateBack(), 1500)
    } catch (err: any) {
      const msg = err?.errMsg || err?.message || '修改失败，请重试'
      Taro.showToast({ title: msg.slice(0, 30), icon: 'none' })
    } finally {
      setSubmitting(false)
    }
  }

  const filteredSlots = selectedCourtId
    ? slots.filter(s => s.courtId === selectedCourtId)
    : slots

  return (
    <View className="edit-match">
      <View className="form-section">
        <Text className="form-label">封面图片</Text>
        <View className="image-picker" onClick={handleChooseImage}>
          {image ? (
            <Image key={image} className="preview-image" src={image} mode="aspectFill" />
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
        <Input className="form-input" placeholder="例：周六下午约球" value={title} onInput={(e) => setTitle(e.detail.value)} />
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
        <Text>{submitting ? '修改中...' : '保存修改'}</Text>
      </View>
    </View>
  )
}
