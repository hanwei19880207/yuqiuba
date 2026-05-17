import Taro from '@tarojs/taro'

const cache = new Map<string, string>()

function logFail(id: string, item: any) {
  if (process.env.NODE_ENV !== 'production') {
    // eslint-disable-next-line no-console
    console.warn('[cloud-file] resolve failed', id, item?.status, item?.errMsg)
  }
}

export async function resolveCloudFileUrl(fileID: string): Promise<string> {
  if (!fileID) return ''
  if (!fileID.startsWith('cloud://')) return fileID
  const cached = cache.get(fileID)
  if (cached) return cached
  try {
    const res = await Taro.cloud.getTempFileURL({ fileList: [fileID] }) as any
    const item = res?.fileList?.[0]
    const url = item?.tempFileURL || ''
    if (url) {
      cache.set(fileID, url)
      return url
    }
    logFail(fileID, item)
    return ''
  } catch (e) {
    logFail(fileID, e)
    return ''
  }
}

export async function resolveCloudFileUrls(fileIDs: string[]): Promise<string[]> {
  if (!fileIDs || fileIDs.length === 0) return []
  const cloudIds: string[] = []
  fileIDs.forEach(id => {
    if (!id || !id.startsWith('cloud://')) return
    if (cache.has(id)) return
    cloudIds.push(id)
  })
  if (cloudIds.length > 0) {
    try {
      const res = await Taro.cloud.getTempFileURL({ fileList: cloudIds }) as any
      const list = res?.fileList || []
      for (let i = 0; i < cloudIds.length; i++) {
        const item = list[i]
        const url = item?.tempFileURL
        if (url) {
          cache.set(cloudIds[i], url)
        } else {
          logFail(cloudIds[i], item)
        }
      }
    } catch (e) {
      logFail(cloudIds.join(','), e)
    }
  }
  return fileIDs.map(id => {
    if (!id) return ''
    if (!id.startsWith('cloud://')) return id
    return cache.get(id) || ''
  })
}
