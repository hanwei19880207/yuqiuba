import { useState, useEffect } from 'react'
import Taro, { getCurrentInstance } from '@tarojs/taro'
import { View, Text, Image, Swiper, SwiperItem, ScrollView } from '@tarojs/components'
import { fetchVenueById, toggleFavoriteVenueCloud, getUserFavoriteVenueIds, fetchCourtsByVenueId, fetchAllSlotsByVenueAndDate } from '../../services/venue'
import { resolveCloudFileUrls } from '../../services/cloud-file'
import { useSharePage } from '../../services/share'
import { getVenueById, getCourtsByVenueId, getSlotsByVenueAndDate } from '../../data/mock'
import { getFavoriteVenues, toggleFavoriteVenue } from '../../data/storage'
import { getVenueImages } from '../../data/images'
import type { Venue, Court, VenueSlot } from '../../types'
import './index.scss'

function cleanImageRef(v: any): string {
  if (typeof v !== 'string' || !v) return ''
  if (v.startsWith('cloud://') || v.startsWith('https://')) return v
  return ''
}

async function resolveVenueImages(venue: Venue): Promise<Venue> {
  const cleanedImage = cleanImageRef(venue.image)
  const cleanedImages = Array.isArray(venue.images) ? venue.images.map(cleanImageRef).filter(Boolean) : venue.images
  const list: string[] = []
  if (cleanedImage && cleanedImage.startsWith('cloud://')) list.push(cleanedImage)
  if (cleanedImages) cleanedImages.forEach(img => { if (img.startsWith('cloud://')) list.push(img) })
  if (list.length === 0) return { ...venue, image: cleanedImage, images: cleanedImages }
  const resolved = await resolveCloudFileUrls(list)
  const map: Record<string, string> = {}
  list.forEach((id, i) => { if (resolved[i]) map[id] = resolved[i] })
  const fix = (v: string) => v.startsWith('cloud://') ? (map[v] || '') : v
  return {
    ...venue,
    image: cleanedImage ? fix(cleanedImage) : cleanedImage,
    images: cleanedImages ? cleanedImages.map(fix).filter(Boolean) : cleanedImages,
  }
}

function getNext7Days(): Array<{ date: string; label: string }> {
  const days: Array<{ date: string; label: string }> = []
  const weekNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
  for (let i = 0; i < 7; i++) {
    const d = new Date()
    d.setDate(d.getDate() + i)
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const label = i === 0 ? '今天' : i === 1 ? '明天' : `${weekNames[d.getDay()]} ${d.getMonth() + 1}/${d.getDate()}`
    days.push({ date: dateStr, label })
  }
  return days
}

export default function VenueDetail() {
  const [venue, setVenue] = useState<Venue | null>(null)
  const [favorited, setFavorited] = useState(false)
  const [useCloud, setUseCloud] = useState(true)

  const [courts, setCourts] = useState<Court[]>([])
  const [slots, setSlots] = useState<VenueSlot[]>([])
  const [selectedDate, setSelectedDate] = useState('')
  const [slotsLoading, setSlotsLoading] = useState(false)
  const days = getNext7Days()

  useSharePage(() => {
    const id = venue?.id || (venue as any)?._id || ''
    const title = venue?.name ? `${venue.name} · 来拼球场馆推荐` : '来拼球 · 找个好场馆'
    return {
      title,
      path: id ? `/pages/venue-detail/index?id=${id}&source=cloud` : '/pages/venue/index',
      imageUrl: venue?.image && (venue.image.startsWith('https://') || venue.image.startsWith('cloud://')) ? venue.image : '',
    }
  })

  useEffect(() => {
    const params = getCurrentInstance().router?.params
    const id = params?.id
    if (!id) return
    const source = params?.source

    const load = async () => {
      if (source !== 'mock') {
        try {
          const data = await Promise.race([
            fetchVenueById(id),
            new Promise<null>((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
          ])
          if (data) {
            setVenue(await resolveVenueImages(data))
            try {
              const favIds = await getUserFavoriteVenueIds()
              setFavorited(favIds.includes(id))
            } catch {}
            loadCourts(id, true)
            return
          }
        } catch {}
      }
      setUseCloud(false)
      const data = getVenueById(id)
      if (data) {
        setVenue(data)
        setFavorited(getFavoriteVenues().includes(id))
        loadCourts(id, false)
      }
    }
    load()
  }, [])

  const loadCourts = async (venueId: string, cloud: boolean) => {
    try {
      if (cloud) {
        const data = await fetchCourtsByVenueId(venueId)
        if (data.length > 0) { setCourts(data); return }
      }
    } catch {}
    setCourts(getCourtsByVenueId(venueId))
  }

  useEffect(() => {
    if (!venue || !selectedDate) return
    const venueId = venue.id || (venue as any)._id
    loadSlots(venueId, selectedDate)
  }, [selectedDate, venue])

  const loadSlots = async (venueId: string, dateStr: string) => {
    setSlotsLoading(true)
    try {
      if (useCloud) {
        const data = await fetchAllSlotsByVenueAndDate(venueId, dateStr)
        setSlots(data)
        setSlotsLoading(false)
        return
      }
    } catch {}
    setSlots(getSlotsByVenueAndDate(venueId, dateStr))
    setSlotsLoading(false)
  }

  const handleDateSelect = (dateStr: string) => {
    setSelectedDate(dateStr)
  }

  const handleSlotClick = (slot: VenueSlot) => {
    if (slot.status !== 'available') return
    const venueId = venue?.id || (venue as any)?._id
    Taro.setStorageSync('publish_venue', {
      venueId,
      venueName: venue?.name || '',
      date: slot.date || selectedDate || '',
      courtId: slot.courtId,
      slotStart: slot.startTime,
      slotEnd: slot.endTime,
    })
    Taro.switchTab({ url: '/pages/publish/index' })
  }

  const handleFavorite = async () => {
    if (!venue) return
    const id = venue.id || (venue as any)._id
    try {
      if (useCloud) {
        const isFav = await toggleFavoriteVenueCloud(id)
        setFavorited(isFav)
        Taro.showToast({ title: isFav ? '已收藏' : '已取消收藏', icon: 'none' })
        return
      }
    } catch {}
    toggleFavoriteVenue(id)
    setFavorited(!favorited)
    Taro.showToast({ title: favorited ? '已取消收藏' : '已收藏', icon: 'none' })
  }

  const handleCall = () => {
    if (!venue?.phone) return
    Taro.makePhoneCall({ phoneNumber: venue.phone })
  }

  const handleNavigate = () => {
    if (!venue?.address) return
    Taro.openLocation({
      latitude: venue.latitude || 39.9,
      longitude: venue.longitude || 116.4,
      name: venue.name,
      address: venue.address,
      scale: 15,
    })
  }

  const handleBook = () => {
    if (!venue) return
    const venueId = venue.id || (venue as any)._id
    Taro.setStorageSync('publish_venue', {
      venueId,
      venueName: venue.name,
      date: selectedDate || '',
    })
    Taro.switchTab({ url: '/pages/publish/index' })
  }

  if (!venue) {
    return (
      <View className="venue-detail">
        <View className="loading"><Text>加载中...</Text></View>
      </View>
    )
  }

  const swiperImages = (venue.images && venue.images.length > 0 && venue.images[0])
    ? venue.images
    : getVenueImages(venue.id || (venue as any)._id || '0')

  const slotsByCourt = courts.map(court => ({
    court,
    courtSlots: slots.filter(s => s.courtId === court.id),
  }))

  return (
    <View className="venue-detail">
      <Swiper className="venue-detail__swiper" indicatorDots autoplay circular>
        {swiperImages.map((img, i) => (
          <SwiperItem key={i}>
            <Image className="swiper-img" src={img} mode="aspectFill" />
          </SwiperItem>
        ))}
      </Swiper>

      <View className="venue-detail__body">
        <View className="venue-detail__name-row">
          <Text className="venue-name">{venue.name}</Text>
          <View className={`fav-btn ${favorited ? 'fav-btn--active' : ''}`} onClick={handleFavorite}>
            <Text>{favorited ? '♥' : '♡'}</Text>
          </View>
        </View>

        <View className="venue-detail__rating-card">
          <View className="rating-big">
            <Text className="rating-score">{venue.rating}</Text>
            <View className="rating-stars">
              <Text className="stars">{'★'.repeat(Math.round(venue.rating / 2))}{'☆'.repeat(5 - Math.round(venue.rating / 2))}</Text>
              <Text className="review-count">{venue.reviews}条评价</Text>
            </View>
          </View>
          <View className="rating-bars">
            <View className="bar-row">
              <Text className="bar-label">环境</Text>
              <View className="bar-track">
                <View className="bar-fill" style={{ width: `${venue.scores.env * 10}%` }} />
              </View>
              <Text className="bar-num">{venue.scores.env}</Text>
            </View>
            <View className="bar-row">
              <Text className="bar-label">服务</Text>
              <View className="bar-track">
                <View className="bar-fill bar-fill--green" style={{ width: `${venue.scores.service * 10}%` }} />
              </View>
              <Text className="bar-num">{venue.scores.service}</Text>
            </View>
            <View className="bar-row">
              <Text className="bar-label">性价比</Text>
              <View className="bar-track">
                <View className="bar-fill bar-fill--purple" style={{ width: `${venue.scores.value * 10}%` }} />
              </View>
              <Text className="bar-num">{venue.scores.value}</Text>
            </View>
          </View>
        </View>

        <View className="venue-detail__info">
          {venue.address && (
            <View className="info-row" onClick={handleNavigate}>
              <Text className="info-icon">📍</Text>
              <Text className="info-text info-text--link">{venue.address}</Text>
              <Text className="info-nav">导航 ›</Text>
            </View>
          )}
          {venue.phone && (
            <View className="info-row" onClick={handleCall}>
              <Text className="info-icon">📞</Text>
              <Text className="info-text info-text--link">{venue.phone}</Text>
            </View>
          )}
          {venue.openHours && (
            <View className="info-row">
              <Text className="info-icon">🕐</Text>
              <Text className="info-text">{venue.openHours}</Text>
            </View>
          )}
          <View className="info-row">
            <Text className="info-icon">💰</Text>
            <Text className="info-text">¥{venue.price}/小时</Text>
          </View>
        </View>

        {courts.length > 0 && (
          <View className="venue-detail__slots-section">
            <Text className="section-title">场地预约</Text>
            <ScrollView scrollX className="date-scroll">
              <View className="date-chips">
                {days.map(d => (
                  <View
                    key={d.date}
                    className={`date-chip ${selectedDate === d.date ? 'date-chip--active' : ''}`}
                    onClick={() => handleDateSelect(d.date)}
                  >
                    <Text className="date-chip-text">{d.label}</Text>
                  </View>
                ))}
              </View>
            </ScrollView>

            {selectedDate && (
              <View className="slots-grid">
                {slotsLoading ? (
                  <View className="slots-loading"><Text>加载中...</Text></View>
                ) : slotsByCourt.length > 0 ? (
                  slotsByCourt.map(({ court, courtSlots }) => (
                    <View key={court.id} className="court-row">
                      <View className="court-label">
                        <Text className="court-name">{court.name}</Text>
                        {court.surface && <Text className="court-surface">{court.surface}</Text>}
                      </View>
                      <ScrollView scrollX className="court-slots-scroll">
                        <View className="court-slots">
                          {courtSlots.length > 0 ? courtSlots.map(slot => (
                            <View
                              key={slot.id}
                              className={`grid-slot ${slot.status === 'available' ? 'grid-slot--available' : 'grid-slot--locked'}`}
                              onClick={() => handleSlotClick(slot)}
                            >
                              <Text className="grid-slot-time">{slot.startTime}-{slot.endTime}</Text>
                              <Text className="grid-slot-price">{slot.status === 'available' ? `¥${slot.price}` : '已占'}</Text>
                            </View>
                          )) : (
                            <View className="no-slots"><Text>暂无时段</Text></View>
                          )}
                        </View>
                      </ScrollView>
                    </View>
                  ))
                ) : (
                  <View className="slots-loading"><Text>暂无场地数据</Text></View>
                )}
              </View>
            )}
          </View>
        )}

        {venue.facilities && venue.facilities.length > 0 && (
          <View className="venue-detail__facilities">
            <Text className="section-title">场馆设施</Text>
            <View className="facility-grid">
              {venue.facilities.map(f => (
                <View key={f} className="facility-chip"><Text>{f}</Text></View>
              ))}
            </View>
          </View>
        )}

        <View className="venue-detail__tags">
          {venue.tags.map(tag => (
            <View key={tag} className="tag-chip"><Text>{tag}</Text></View>
          ))}
        </View>
      </View>

      <View className="venue-detail__bar">
        <View className="bar-call" onClick={handleCall}>
          <Text>📞 电话</Text>
        </View>
        <View className="bar-book" onClick={handleBook}>
          <Text>发布约球</Text>
        </View>
      </View>
    </View>
  )
}
