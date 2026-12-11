// 本地存储的安全封装：任何异常或脏数据都回退到默认值，避免页面因缓存问题崩溃。

export const QUICK_CATEGORY_LIMIT_KEY = 'quick_category_limit'
export const DEFAULT_QUICK_CATEGORY_LIMIT = 5
export const MIN_QUICK_CATEGORY_LIMIT = 5
export const MAX_QUICK_CATEGORY_LIMIT = 8

export function readQuickCategoryLimit(): number {
  return readStorageInt(QUICK_CATEGORY_LIMIT_KEY, DEFAULT_QUICK_CATEGORY_LIMIT, MIN_QUICK_CATEGORY_LIMIT, MAX_QUICK_CATEGORY_LIMIT)
}

export function writeQuickCategoryLimit(value: number): void {
  const num = Math.round(value)
  const clamped = num < MIN_QUICK_CATEGORY_LIMIT ? MIN_QUICK_CATEGORY_LIMIT : (num > MAX_QUICK_CATEGORY_LIMIT ? MAX_QUICK_CATEGORY_LIMIT : num)
  writeStorageString(QUICK_CATEGORY_LIMIT_KEY, `${clamped}`)
}

export function readStorageString(key: string, defaultValue: string = ''): string {
  try {
    const value = uni.getStorageSync(key)
    if (value == null) return defaultValue
    return `${value}`
  } catch (error) {
    console.error('读取本地配置失败', key, error)
    return defaultValue
  }
}

export function writeStorageString(key: string, value: string): void {
  try {
    uni.setStorageSync(key, value)
  } catch (error) {
    console.error('保存本地配置失败', key, error)
  }
}

export function readStorageInt(key: string, defaultValue: number, min: number, max: number): number {
  const text = readStorageString(key, `${defaultValue}`)
  const value = Number(text)
  if (isNaN(value)) return defaultValue
  const rounded = Math.round(value)
  if (rounded < min) return min
  if (rounded > max) return max
  return rounded
}
