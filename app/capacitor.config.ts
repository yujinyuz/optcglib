import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.yujinyuz.optcglib',
  appName: 'OPTCG Lib',
  webDir: 'dist',
  // keep content clear of the notch/home indicator without CSS changes
  ios: { contentInset: 'always' },
}

export default config
