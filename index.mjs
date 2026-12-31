import { createHmac, randomUUID, timingSafeEqual } from "node:crypto"
import { setTimeout as sleep } from "node:timers/promises"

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
const saleEvents = ["checkout.granted", "checkout.refunded"]
const laterEvents = ["refund"]
const isHash = (value) => /^0x[0-9a-f]{64}$/.test(value)

async function send(url, options, refused) {
  let response, result
  try {
    response = await fetch(url, options)
    if (response.status >= 500) throw Error("HTTP " + response.status)
    result = await response.json()
  } catch (cause) {
    const { status } = response ?? {}
    throw Object.assign(Error("PlayToken did not answer. Try again.", { cause }), status && { status })
  }
  if (!response.ok) throw Object.assign(Error(result?.error || refused), { status: response.status })
  return result
}

export function createPlayTokenServer({ site, game, secret }) {
  const { origin } = endpoint(site)
  if (!/^[a-f0-9]{16}$/.test(game)) throw Error("Invalid game ID.")
  const key = String(secret).trim()
  if (!/^playtoken_[a-f0-9]{64}$/.test(key))
    throw Error("Use the secret that your server received when you approved it in Studio.")
  const sign = (...parts) => createHmac("sha256", key).update(parts.join("\n")).digest("hex")
  async function call(action, input, signal) {
    const body = JSON.stringify(input)
    const timestamp = String(now()),
      nonce = randomUUID()
    const timeout = AbortSignal.timeout(30000)
    return send(origin + "/v2/server/" + action + "?game=" + game, {
      method: "POST",
      redirect: "error",
      body,
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
      headers: {
        "content-type": "application/json",
        "playtoken-time": timestamp,
        "playtoken-nonce": nonce,
        "playtoken-signature": sign("v2", origin, game, action, timestamp, nonce, body),
      },
    }, "PlayToken request failed.")
  }

  function verifyWebhook(raw, headers) {
    const get = (name) => headers.get?.(name) ?? headers[name]
    const stamp = get("playtoken-time"),
      signature = get("playtoken-signature")
    if (
      typeof stamp !== "string" ||
      !/^\d+$/.test(stamp) ||
      Math.abs(now() - Number(stamp)) > 90 ||
      !/^[a-f0-9]{64}$/.test(signature)
    )
      throw Error("Missing or expired webhook signature.")
    const body = Buffer.from(raw).toString("utf8")
    if (!timingSafeEqual(Buffer.from(signature), Buffer.from(sign("webhook-v2", game, stamp, body))))
      throw Error("Invalid webhook signature.")
    const event = JSON.parse(body)
    const types = event.eventId === event.order ? saleEvents : laterEvents
    if (
      event.game !== game ||
      !isHash(event.eventId) ||
      !isHash(event.order) ||
      !types.includes(event.type)
    )
      throw Error("Unexpected PlayToken event.")
    return event
  }

  const next = (signal) => call("event", { events: laterEvents }, signal)

  async function hand(target, { body, timestamp, signature }, signal) {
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

  async function deliverNext(url, { signal } = {}) {
    const target = endpoint(url)
    const envelope = await next(signal)
    return envelope && hand(target, envelope, signal)
  }

  async function listen(url, { signal, onError = console.error, onDelivered } = {}) {
    const target = endpoint(url)
    let backoff = 500
    while (!signal?.aborted) {
      try {
        const envelope = await next(signal)
        backoff = 500
        if (!envelope) continue
        const event = await hand(target, envelope, signal)
        await onDelivered?.(event)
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
    createCheckout: ({ reference, price, name, player, outcomes, weights }) =>
      call("create", { reference, price, name, player, outcomes, weights }),
    getCheckout: ({ reference }) => call("get", { reference }),
    getSettlement: ({ reference }) => call("statement", { reference }),
    verifyWebhook,
    deliverNext,
    listen,
  }
}

export async function beginServerConnection({ site, game, signal }) {
  const { origin } = endpoint(site)
  if (!/^[a-f0-9]{16}$/.test(game)) throw Error("Invalid game ID.")
  async function pair(input) {
    const timeout = AbortSignal.timeout(15000)
    return send(origin + "/v2/pairing", {
      method: "POST",
      headers: { "content-type": "application/json" },
      redirect: "error",
      body: JSON.stringify({ game, ...input }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    }, "Could not check the server connection.")
  }
  const { code, ticket, expires } = await pair({})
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
