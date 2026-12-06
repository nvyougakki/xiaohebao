export function syncNativeTheme(): void {
  let theme = 'light'
  try {
    const info = uni.getSystemInfoSync()
    const appTheme = info.appTheme
    const osTheme = info.osTheme
    if (appTheme != null && appTheme != 'auto') {
      theme = appTheme
    } else if (osTheme != null) {
      theme = osTheme
    } else {
      theme = info.theme || 'light'
    }
  } catch (error) {
    theme = 'light'
  }
  const isDark = theme == 'dark'
  uni.setNavigationBarColor({
    frontColor: isDark ? '#ffffff' : '#000000',
    backgroundColor: isDark ? '#1F1F1F' : '#F6F7FB'
  })
  uni.setTabBarStyle({
    color: isDark ? '#CACACA' : '#9295A5',
    selectedColor: isDark ? '#A09AFF' : '#625BF6',
    backgroundColor: isDark ? '#1F1F1F' : '#FFFFFF',
    borderStyle: isDark ? 'white' : 'black'
  })
}
