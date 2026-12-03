// Mode démonstration : ouvert depuis l'écran de connexion, il vit le temps de la visite.
// Les données personnelles de l'appareil (panier, favoris, suivis) sont mises de côté puis rendues intactes.
// À importer avant tout autre module de l'app : certains lisent le stockage dès leur chargement.
const FLAG = "vanora.demo"
const BACKUP = "vanora.demo.backup"

const personalKeys = () =>
  Object.keys(localStorage).filter(
    (k) => k.startsWith("vanora.") && !k.startsWith("vanora.cache.") && k !== BACKUP,
  )

function restore() {
  const saved = localStorage.getItem(BACKUP)
  if (saved === null) return
  personalKeys().forEach((k) => localStorage.removeItem(k))
  for (const [key, value] of Object.entries(JSON.parse(saved) as Record<string, string>)) {
    localStorage.setItem(key, value)
  }
  localStorage.removeItem(BACKUP)
}

export const demoMode = (() => {
  try {
    const on = sessionStorage.getItem(FLAG) === "1"
    // App fermée pendant une démonstration : l'appareil retrouve ses données
    if (!on) restore()
    return on
  } catch {
    return false
  }
})()

export function enterDemo() {
  try {
    const saved = Object.fromEntries(personalKeys().map((k) => [k, localStorage.getItem(k) ?? ""]))
    localStorage.setItem(BACKUP, JSON.stringify(saved))
    sessionStorage.setItem(FLAG, "1")
    personalKeys().forEach((k) => localStorage.removeItem(k))
  } catch {
    return
  }
  location.replace(location.pathname)
}

export function exitDemo() {
  try {
    sessionStorage.removeItem(FLAG)
    restore()
  } catch {
    // Le stockage se remettra en ordre à la prochaine ouverture
  }
  location.replace(location.pathname)
}
