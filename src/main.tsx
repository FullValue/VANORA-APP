import React from "react"
import ReactDOM from "react-dom/client"
import App from "./App"
import { CartProvider } from "./commerce/cart"
import { startLiveCatalogue } from "./commerce/liveCatalogue"
import "./index.css"

startLiveCatalogue()

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <CartProvider>
      <App />
    </CartProvider>
  </React.StrictMode>,
)
