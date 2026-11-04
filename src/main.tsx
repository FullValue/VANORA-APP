import React from "react"
import ReactDOM from "react-dom/client"
import App from "./App"
import { CartProvider } from "./commerce/cart"
import { startContent } from "./backend"
import { startCustomerAccount } from "./commerce/customerAccount"
import { startLiveCatalogue } from "./commerce/liveCatalogue"
import "./index.css"

startLiveCatalogue()
startCustomerAccount()
startContent()

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <CartProvider>
      <App />
    </CartProvider>
  </React.StrictMode>,
)
