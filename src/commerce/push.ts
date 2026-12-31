import { Capacitor } from "@capacitor/core"
import { PushNotifications } from "@capacitor/push-notifications"
import { supabase } from "../backend"
import { demoMode } from "./demoMode"

// Notifications sur l'écran verrouillé. Apple donne un jeton à ce téléphone ; il est rattaché au compte connecté,
// et retiré à la déconnexion. Rien n'est demandé au lancement : le client l'active lui-même.
export const pushSupported = Capacitor.getPlatform() === "ios" && !demoMode
export type PushState = "actif" | "refuse" | "a_demander"

let token: string | null = null
let started = false

const attach = async () => {
  if (!supabase || !token) return
  const { data } = await supabase.auth.getSession()
  if (!data.session) return
  const { error } = await supabase.rpc("register_push", { p_token: token, p_platform: "ios" })
  if (error) console.warn("push", error.message)
}

export async function pushState(): Promise<PushState> {
  if (!pushSupported) return "a_demander"
  const { receive } = await PushNotifications.checkPermissions()
  return receive === "granted" ? "actif" : receive === "denied" ? "refuse" : "a_demander"
}

// À l'ouverture de l'app : le jeton peut changer, il est relu à chaque fois. Un toucher ouvre la bonne page.
export async function startPush(onOpen: (target: string | null) => void) {
  if (!pushSupported || started) return
  started = true
  await PushNotifications.addListener("registration", ({ value }) => {
    token = value
    void attach()
  })
  await PushNotifications.addListener("registrationError", (e) => console.warn("push", e.error))
  await PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
    const target = notification.data?.target
    onOpen(typeof target === "string" ? target : null)
  })
  supabase?.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_IN") window.setTimeout(() => void attach(), 0)
  })
  if ((await pushState()) === "actif") await PushNotifications.register()
}

export async function enablePush(): Promise<PushState> {
  if (!pushSupported) return "a_demander"
  const { receive } = await PushNotifications.requestPermissions()
  if (receive === "granted") await PushNotifications.register()
  return pushState()
}

// Avant la déconnexion : le compte suivant ne doit pas recevoir les messages du précédent
export async function detachPush() {
  if (supabase && token) await supabase.rpc("unregister_push", { p_token: token })
}

export const clearBadge = () => {
  if (pushSupported) void PushNotifications.removeAllDeliveredNotifications()
}

export async function offersAllowed(): Promise<boolean> {
  if (!supabase) return false
  const { data, error } = await supabase.rpc("my_push_offers")
  if (error) throw new Error("Vos préférences n’ont pas pu être lues.")
  return data === true
}

export async function allowOffers(on: boolean) {
  if (!supabase) return
  const { error } = await supabase.rpc("set_my_push_offers", { p_on: on })
  if (error) throw new Error("Votre choix n’a pas été enregistré. Merci de réessayer.")
}
