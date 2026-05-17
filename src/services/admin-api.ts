import Taro from '@tarojs/taro'

function getAdminToken(): string {
  return Taro.getStorageSync('admin_token') || ''
}

export async function callAdminApi(functionName: string, data: Record<string, any> = {}): Promise<any> {
  const res = await Taro.cloud.callFunction({
    name: functionName,
    data: { ...data, token: getAdminToken() },
  }) as any
  const result = res?.result
  if (result && typeof result === 'object' && result.errCode && result.errCode !== 0) {
    const err: any = new Error(result.errMsg || `云函数 ${functionName} 返回 errCode ${result.errCode}`)
    err.errCode = result.errCode
    err.errMsg = result.errMsg
    throw err
  }
  return result
}

export async function fetchAdminStats() {
  return callAdminApi('admin-stats', {})
}

export async function fetchAdminVenues(status: string = 'all', skip = 0, limit = 20) {
  return callAdminApi('admin-venues', { action: 'list', status, skip, limit })
}

export async function fetchAdminVenue(venueId: string) {
  return callAdminApi('admin-venues', { action: 'get', venueId })
}

export async function approveVenue(venueId: string) {
  return callAdminApi('admin-venues', { action: 'approve', venueId })
}

export async function rejectVenue(venueId: string, reason: string) {
  return callAdminApi('admin-venues', { action: 'reject', venueId, reason })
}

export async function updateAdminVenue(venueId: string, data: Record<string, any>) {
  return callAdminApi('admin-venues', { action: 'update', venueId, data })
}

export async function fetchAdminCourts(venueId: string) {
  return callAdminApi('admin-courts', { action: 'list', venueId })
}

export async function addAdminCourt(venueId: string, name: string, surface = '硬地', indoor = false, sortOrder = 1) {
  return callAdminApi('admin-courts', { action: 'add', venueId, name, surface, indoor, sortOrder })
}

export async function deleteAdminCourt(courtId: string) {
  return callAdminApi('admin-courts', { action: 'delete', courtId })
}

export async function generateAdminSlots(venueId: string, courtId: string, courtName: string, startDate: string, endDate: string, times: Array<{ start: string; end: string }>, price: number) {
  return callAdminApi('admin-slots', { action: 'generate', venueId, courtId, courtName, startDate, endDate, times, price })
}

export async function fetchAdminSlots(venueId: string, date?: string, courtId?: string) {
  return callAdminApi('admin-slots', { action: 'list', venueId, date, courtId })
}

export async function dedupeAdminSlots(venueId: string) {
  return callAdminApi('admin-slots', { action: 'dedupe', venueId })
}
