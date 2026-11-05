// Prix en promotion. Même calcul que dans l'app (src/commerce/liveCatalogue.ts) :
// le client paie exactement le prix affiché, arrondi au centime par flacon.
export const promoUnitPrice = (unitPrice: number, percent: number) =>
  Math.round(unitPrice * (100 - percent)) / 100

// Réduction d'une ligne de commande, en euros
export const promoLineReduction = (subtotal: number, quantity: number, percent: number) => {
  const unit = subtotal / quantity
  return Math.round((subtotal - promoUnitPrice(unit, percent) * quantity) * 100) / 100
}
