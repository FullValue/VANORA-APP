import { Capacitor, registerPlugin } from "@capacitor/core"
import { Browser } from "@capacitor/browser"
import { invokeFunction } from "../backend"

// Carte de fidélité dans le portefeuille du téléphone : Apple Wallet sur iPhone, Google Wallet sur Android.
// La carte est fabriquée et signée par la fonction serveur « wallet », puis se met à jour toute seule.
type VanoraWallet = {
  isAvailable(): Promise<{ available: boolean }>
  addPass(options: { url: string }): Promise<{ added: boolean; already: boolean }>
}

const nativeWallet = registerPlugin<VanoraWallet>("VanoraWallet")

export type WalletKind = "apple" | "google"

export const walletKind: WalletKind | null =
  Capacitor.getPlatform() === "ios" ? "apple" : Capacitor.getPlatform() === "android" ? "google" : null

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
  if (!walletKind) throw new Error("La carte Wallet s’ajoute depuis l’app sur téléphone.")
  const links = await invokeFunction<{ apple?: string; google?: string }>("wallet/link", {
    google: walletKind === "google",
  })
  if (walletKind === "apple") {
    if (!links.apple) throw new Error("La carte Apple Wallet n’est pas encore disponible.")
    try {
      return (await nativeWallet.addPass({ url: links.apple })).added
    } catch {
      // Écran Apple indisponible dans l'app : Safari ouvre la carte et propose « Ajouter à Apple Wallet »
      await Browser.open({ url: links.apple, presentationStyle: "popover" })
      return false
    }
  }
  if (!links.google) throw new Error("La carte Google Wallet n’est pas encore disponible.")
  await Browser.open({ url: links.google })
  return true
}
