// En premier : rend ses données à l'appareil avant que les autres modules ne les lisent
import "./commerce/demoMode"
import { Capacitor } from "@capacitor/core"
import { StatusBar } from "@capacitor/status-bar"
import React from "react"
import ReactDOM from "react-dom/client"
import App from "./App"
import { CartProvider } from "./commerce/cart"
import { startContent } from "./backend"
import { startCustomerAccount } from "./commerce/customerAccount"
import { startLiveCatalogue } from "./commerce/liveCatalogue"
import "./index.css"

// Android : la page passe sous la barre d'état, comme sur iPhone
if (Capacitor.getPlatform() === "android") void StatusBar.setOverlaysWebView({ overlay: true })

startLiveCatalogue()
startCustomerAccount()
startContent()

// Une erreur imprévue ne laisse jamais un écran blanc : le client peut relancer l'app
class Rescue extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: unknown) {
    console.error(error)
    // Le préloader attend l'app : il doit se lever même quand elle n'a pas pu s'afficher
    window.dispatchEvent(new Event("vanora:ready"))
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="rescue">
        <h1>Un imprévu est survenu</h1>
        <p>Votre panier est conservé.</p>
        <button className="button button-dark" onClick={() => window.location.reload()}>
          Relancer l’app
        </button>
      </main>
    )
  }
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Rescue>
      <CartProvider>
        <App />
      </CartProvider>
    </Rescue>
  </React.StrictMode>,
)
