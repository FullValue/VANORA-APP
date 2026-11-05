import type { CapacitorConfig } from "@capacitor/cli"

const config: CapacitorConfig = {
  appId: "com.vanoraparfums.app",
  appName: "VANORA",
  webDir: "dist",
  ios: { contentInset: "never" },
  plugins: {
    SplashScreen: {
      launchShowDuration: 800,
      backgroundColor: "#2b241d",
      showSpinner: false,
    },
  },
}

export default config
