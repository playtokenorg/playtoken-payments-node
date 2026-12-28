import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomUUID,
  sign,
  verify,
} from "node:crypto"
import { setTimeout as sleep } from "node:timers/promises"

export function generateMerchantKeys() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519")
  return {
    publicKey: publicKey.export({ type: "spki", format: "der" }).toString("base64url"),
    privateKey: privateKey.export({ type: "pkcs8", format: "pem" }),
  }
}

function endpoint(input) {
  const url = new URL(input)
  if (
    url.username ||
    url.password ||
    !(
      url.protocol === "https:" ||
      (url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))
    )
  )
    throw Error("Use HTTPS or a loopback address.")
  return url
}

const now = () => Math.floor(Date.now() / 1000)

export function createPlayTokenServer({ site, game, privateKey, verificationKey }) {
  const { origin } = endpoint(site)
  if (!/^[a-f0-9]{16}$/.test(game)) throw Error("Invalid game ID.")
  const signer = createPrivateKey(privateKey)
  const verifier = createPublicKey({
    key: Buffer.from(verificationKey, "base64url"),
    format: "der",
    type: "spki",
  })
  if (signer.asymmetricKeyType !== "ed25519" || verifier.asymmetricKeyType !== "ed25519")
    throw Error("Use Ed25519 keys.")
  async function call(action, input, signal) {
    const body = JSON.stringify(input)
    const timestamp = String(now()),
      nonce = randomUUID()
    const signed = Buffer.from(["v2", origin, game, action, timestamp, nonce, body].join("\n"))
    const timeout = AbortSignal.timeout(30000)
    const response = await fetch(origin + "/v2/server/" + action + "?game=" + game, {
      method: "POST",
      redirect: "error",
      body,
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
      headers: {
        "content-type": "application/json",
        "playtoken-time": timestamp,
        "playtoken-nonce": nonce,
        "playtoken-signature": sign(null, signed, signer).toString("base64url"),
      },
    })
    const result = await response.json()
    if (!response.ok)
      throw Object.assign(Error(result?.error || "PlayToken request failed."), {
        status: response.status,
      })
    return result
  }

  function verifyWebhook(raw, headers) {
    const get = (name) => headers.get?.(name) ?? headers[name]
    const stamp = get("playtoken-time"),
      signature = get("playtoken-signature")
    if (
      typeof stamp !== "string" ||
      !/^\d+$/.test(stamp) ||
      Math.abs(now() - Number(stamp)) > 90 ||
      typeof signature !== "string"
    )
      throw Error("Missing or expired webhook signature.")
    const signed = Buffer.concat([
      Buffer.from("webhook-v2\n" + game + "\n" + stamp + "\n"),
      Buffer.from(raw),
    ])
    if (!verify(null, signed, verifier, Buffer.from(signature, "base64url")))
      throw Error("Invalid webhook signature.")
    const event = JSON.parse(Buffer.from(raw).toString("utf8"))
    if (
      event.game !== game ||
      event.eventId !== event.order ||
      !/^0x[0-9a-f]{64}$/.test(event.order) ||
      !["checkout.granted", "checkout.refunded"].includes(event.type)
    )
      throw Error("Unexpected PlayToken event.")
    return event
  }

  async function deliverNext(url, { signal } = {}) {
    const target = endpoint(url)
    const envelope = await call("event", {}, signal)
    if (!envelope) return null
    const { body, timestamp, signature } = envelope
    const headers = {
      "content-type": "application/json",
      "playtoken-time": timestamp,
      "playtoken-signature": signature,
    }
    const event = verifyWebhook(body, headers)
    const timeout = AbortSignal.timeout(10000)
    const response = await fetch(target, {
      method: "POST",
      headers,
      body,
      redirect: "error",
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
    })
    await response.body?.cancel()
    if (!response.ok)
      throw Error("Webhook returned HTTP " + response.status + ". Delivery remains pending.")
    await call("ack", { eventId: event.eventId }, signal)
    return event
  }

  async function listen(url, { signal, onError = console.error, onDelivered } = {}) {
    endpoint(url)
    let backoff = 500
    while (!signal?.aborted) {
      try {
        const event = await deliverNext(url, { signal })
        if (event) await onDelivered?.(event)
        backoff = 500
      } catch (error) {
        if (signal?.aborted) return
        await onError(error)
        await sleep(backoff, undefined, { signal }).catch((err) => {
          if (!signal?.aborted) throw err
        })
        backoff = Math.min(30000, backoff * 2)
      }
    }
  }

  return {
    beginLink: ({ player }) => call("begin", { player }),
    completeLink: ({ player, link }) => call("complete", { player, link }),
    async createCheckout(input) {
      const { player, reference, price, outcomes, weights } = input
      if ("player" in input && (typeof player !== "string" || !player.trim()))
        throw Error("Omit player for guest checkout or supply a linked player ID.")
      return call("create", { player, reference, price, outcomes, weights })
    },
    getCheckout: ({ reference }) => call("get", { reference }),
    getSettlement: ({ reference }) => call("statement", { reference }),
    verifyWebhook,
    deliverNext,
    listen,
  }
}

export async function beginServerConnection({ site, game, publicKey, signal }) {
  const { origin } = endpoint(site)
  if (!/^[a-f0-9]{16}$/.test(game)) throw Error("Invalid game ID.")
  async function pair(input) {
    const timeout = AbortSignal.timeout(15000)
    const response = await fetch(origin + "/v2/pairing", {
      method: "POST",
      headers: { "content-type": "application/json" },
      redirect: "error",
      body: JSON.stringify({ game, ...input }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
    const body = await response.json()
    if (!response.ok) throw Error(body.error || "Could not check the server connection.")
    return body
  }
  const { code, ticket, expires } = await pair({ publicKey })
  const url = origin + "/studio/connect?game=" + game + "#" + code
  async function wait() {
    while (now() < expires) {
      const result = await pair({ ticket })
      if (result.status === "approved") return result
      if (result.status === "declined") throw Error("Connection declined in Studio.")
      await sleep(1500, undefined, { signal })
    }
    throw Error("Connection expired. Start again.")
  }
  return { code, url, expires, wait }
}
