// Envoi d'e-mails par Resend, depuis le domaine vérifié vanora-parfums.com.
// Un e-mail qui échoue ne bloque jamais une vente : les appels métier passent par sendQuietly.
const FROM = Deno.env.get("EMAIL_FROM") ?? "VANORA <contact@vanora-parfums.com>"

export const esc = (value: unknown) =>
  String(value ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!
  )

export const euros = (cents: number) =>
  (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" })

export type Email = { to: string; subject: string; html: string; replyTo?: string | null }

// Le contenu passé ici est déjà échappé par la fonction qui construit le message
export const layout = (title: string, body: string) => `<!doctype html><html lang="fr"><body style="margin:0;background:#f6f2ec;padding:24px 12px;font-family:Helvetica,Arial,sans-serif;color:#29261f">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:12px;padding:28px 24px">
<p style="margin:0 0 20px;font-size:18px;letter-spacing:.18em">VANORA</p>
<h1 style="margin:0 0 14px;font-size:21px;font-weight:600">${esc(title)}</h1>
<div style="font-size:15px;line-height:1.55">${body}</div>
</div></body></html>`

export async function sendEmail(email: Email) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`,
    },
    body: JSON.stringify({
      from: FROM,
      to: [email.to],
      subject: email.subject,
      html: email.html,
      ...(email.replyTo ? { reply_to: email.replyTo } : {}),
    }),
  })
  if (!res.ok) {
    const detail = await res.json().catch(() => null)
    throw new Error(detail?.message ?? `Resend ${res.status}`)
  }
}

export async function sendQuietly(...emails: (Email | null)[]) {
  for (const email of emails) {
    if (!email) continue
    try {
      await sendEmail(email)
    } catch (error) {
      console.error("E-mail non envoyé :", email.subject, error)
    }
  }
}

export const formatGiftCode = (code: string) =>
  /^VC[0-9A-F]{16}$/.test(code)
    ? `VC-${(code.slice(2).match(/.{1,4}/g) ?? []).join("-")}`
    : (code.match(/.{1,4}/g) ?? []).join("-")

const until = (expiresAt?: string | null) =>
  expiresAt
    ? ` Elle est valable jusqu’au ${new Date(expiresAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" })}.`
    : ""

const codeBlock = (code: string) =>
  `<p style="margin:18px 0;padding:16px;border-radius:10px;background:#f6f2ec;font-size:21px;letter-spacing:.08em;text-align:center"><b>${esc(formatGiftCode(code))}</b></p>`

type GiftCard = {
  code: string
  cents: number
  buyerFirstName: string
  buyerEmail: string
  recipientName?: string | null
  recipientEmail?: string | null
  message?: string | null
  expiresAt?: string | null
  replyTo: string | null
}

// L'acheteur reçoit toujours son code ; le destinataire le reçoit aussi si l'acheteur a donné son e-mail
export function giftCardEmails(card: GiftCard): Email[] {
  const amount = euros(card.cents)
  const emails: Email[] = [
    {
      to: card.buyerEmail,
      replyTo: card.replyTo,
      subject: "Votre carte cadeau VANORA",
      html: layout(
        "Votre carte cadeau est prête",
        `<p>Bonjour ${esc(card.buyerFirstName)},</p>
<p>Merci pour votre achat. Voici le code de la carte cadeau de <b>${amount}</b>${card.recipientName ? `, pour ${esc(card.recipientName)}` : ""} :</p>
${codeBlock(card.code)}
<p>${card.recipientEmail ? `Nous l’avons aussi envoyée à ${esc(card.recipientEmail)}.` : "Vous pouvez la transmettre telle quelle."} Elle se saisit au moment du paiement dans l’app VANORA.${until(card.expiresAt)}</p>
<p style="color:#716e68;font-size:13px">Gardez ce code précieusement : il donne accès au solde de la carte.</p>`,
      ),
    },
  ]
  if (card.recipientEmail) {
    emails.push({
      to: card.recipientEmail,
      replyTo: card.replyTo,
      subject: `${card.buyerFirstName} vous offre une carte cadeau VANORA`,
      html: layout(
        "Une carte cadeau pour vous",
        `<p>Bonjour${card.recipientName ? ` ${esc(card.recipientName)}` : ""},</p>
<p><b>${esc(card.buyerFirstName)}</b> vous offre une carte cadeau VANORA de <b>${amount}</b>.</p>
${card.message ? `<p style="margin:16px 0;padding-left:14px;border-left:3px solid #c8b494;font-style:italic">${esc(card.message)}</p>` : ""}
${codeBlock(card.code)}
<p>Choisissez vos parfums dans l’app VANORA et saisissez ce code au moment du paiement.${until(card.expiresAt)}</p>`,
      ),
    })
  }
  return emails
}
