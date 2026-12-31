import type { CapacitorConfig } from "@capacitor/cli"

const config: CapacitorConfig = {
  appId: "com.vanoraparfums.app",
  appName: "VANORA",
  webDir: "dist",
  // Même beige que la première image du préloader : écran de lancement, vue web et préloader s'enchaînent sans saut
  backgroundColor: "#e7ddca",
  ios: { contentInset: "never", backgroundColor: "#e7ddca" },
  plugins: {
    // App ouverte : la notification s'affiche quand même en haut de l'écran
    PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
    SplashScreen: {
      launchShowDuration: 0,
      launchFadeOutDuration: 0,
      backgroundColor: "#e7ddca",
      showSpinner: false,
    },
  },
}

export default config
