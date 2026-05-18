import { useShareAppMessage, useShareTimeline } from '@tarojs/taro'

const APP_BRAND = '来拼球'

export interface SharePayload {
  title?: string
  path?: string
  imageUrl?: string
}

const DEFAULT_TITLE = `${APP_BRAND} · 找球友 / 订场馆 / 约一场`
const DEFAULT_PATH = '/pages/discover/index'

export function useSharePage(getter: () => SharePayload | void) {
  useShareAppMessage(() => {
    const p = getter() || {}
    return {
      title: (p.title && p.title.trim()) || DEFAULT_TITLE,
      path: p.path || DEFAULT_PATH,
      imageUrl: p.imageUrl || '',
    }
  })

  useShareTimeline(() => {
    const p = getter() || {}
    return {
      title: (p.title && p.title.trim()) || DEFAULT_TITLE,
      query: p.path && p.path.includes('?') ? p.path.split('?')[1] : '',
      imageUrl: p.imageUrl || '',
    }
  })
}
