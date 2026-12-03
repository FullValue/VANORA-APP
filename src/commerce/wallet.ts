import { Capacitor, registerPlugin } from "@capacitor/core"
import { Browser } from "@capacitor/browser"
import { invokeFunction } from "../backend"
import { demoMode } from "./demoMode"

// Carte de fidélité dans le portefeuille du téléphone : Apple Wallet sur iPhone, Google Wallet sur Android.
// La carte est fabriquée et signée par la fonction serveur « wallet », puis se met à jour toute seule.
type VanoraWallet = {
  isAvailable(): Promise<{ available: boolean }>
  addPass(options: { url: string }): Promise<{ added: boolean; already: boolean }>
}

const nativeWallet = registerPlugin<VanoraWallet>("VanoraWallet")

export type WalletKind = "apple" | "google"

const platform = Capacitor.getPlatform()
// Dans l'app : Apple Wallet sur iPhone, Google Wallet sur Android. Sur le web : Google sur Android, Apple ailleurs.
export const walletKind: WalletKind =
  platform === "ios"
    ? "apple"
    : platform === "android"
      ? "google"
      : /android/i.test(navigator.userAgent)
        ? "google"
        : "apple"

export async function walletAvailable(): Promise<boolean> {
  if (walletKind === "apple") {
    try {
      return (await nativeWallet.isAvailable()).available
    } catch {
      return false
    }
  }
  return walletKind === "google"
}

// Renvoie true quand la carte est dans le portefeuille
export async function addLoyaltyCardToWallet(): Promise<boolean> {
  if (demoMode) throw new Error("En démonstration, la carte n’est pas ajoutée au portefeuille.")
  const links = await invokeFunction<{ apple?: string; google?: string }>("wallet/link", {
    google: walletKind === "google",
  })
  if (walletKind === "apple") {
    if (!links.apple) throw new Error("La carte Apple Wallet n’est pas encore disponible.")
    // Sur le web, Safari ouvre la carte et propose « Ajouter » ; ailleurs le fichier .pkpass est téléchargé
    if (platform === "web") {
      window.location.href = links.apple
      return false
    }
    try {
      return (await nativeWallet.addPass({ url: links.apple })).added
    } catch {
      // Écran Apple indisponible dans l'app : Safari ouvre la carte et propose « Ajouter à Apple Wallet »
      await Browser.open({ url: links.apple, presentationStyle: "popover" })
      return false
    }
  }
  if (!links.google) throw new Error("La carte Google Wallet n’est pas encore disponible.")
  if (platform === "web") {
    window.open(links.google, "_blank", "noopener")
    return true
  }
  await Browser.open({ url: links.google })
  return true
}
