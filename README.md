# PlayToken Payments for Node

Sell items inside your game from a Node server. Players pay in USDC from their own wallet, and you keep 93% of every sale. Your game keeps its own shop, art and inventory. [PlayToken](https://staging.playtoken.io) takes the payment and tells your server when to hand over the item.

> **Staging uses Base Sepolia.** Set `site` to `https://staging.playtoken.io` and use a fresh wallet. USDC on this network has no cash value.

It works with a game made in any engine. It needs Node 22 or newer and has no dependencies. It holds your server's secret, so it belongs on a server and never in a browser.

## Install

```bash
npm install https://github.com/playtokenorg/playtoken-payments-node/releases/download/v0.8.2/playtoken-payments-node-0.8.2.tgz
```

Commit the lockfile. The npm `latest` tag can lag behind a GitHub release. Check `npm ls @playtoken/payments` after installation. Servers on 0.2.0 cannot receive creator refunds. Implement the reversal below before upgrading, then reconcile outstanding orders with your inventory.

## Connect your server

Register the game in [Studio](https://staging.playtoken.io/studio) and copy its game ID. Set `GAME_ID` and set `PLAYTOKEN_CONFIG` to a new file path in a private directory outside the project. Run this once in your server terminal. Approve only the matching game and code.

```js
import { beginServerConnection } from "@playtoken/payments"
import { writeFileSync } from "node:fs"

const site = "https://staging.playtoken.io"
const request = await beginServerConnection({ site, game: process.env.GAME_ID })
console.log("Open", request.url, "and match code", request.code)
const { game, secret, chain, contract } = await request.wait()
writeFileSync(process.env.PLAYTOKEN_CONFIG, JSON.stringify({ site, game, secret, chain, contract }), {
  flag: "wx", mode: 0o600,
})
```

Keep this file on the server. Reconnecting replaces the previous secret. Update every listener when you replace it.

## Sell an item

The [shop example](examples/shop.mjs) uses SQLite from Node 22.13 or newer. The SDK itself still works on Node 22. Copy `examples/shop.mjs` from the installed package next to your server module. Use a persistent private database file and start the listener once when your game server starts.

```js
import { createPlayTokenServer } from "@playtoken/payments"
import { readFileSync } from "node:fs"
import { openShop } from "./shop.mjs"

const config = JSON.parse(readFileSync(process.env.PLAYTOKEN_CONFIG, "utf8"))
const payments = createPlayTokenServer(config)
const shop = openShop(process.env.SHOP_DB, config, payments)
const stop = new AbortController()
const listening = shop.listen(stop.signal)

export async function buyCape(purchaseId, playerId) {
  const order = await shop.buy(purchaseId, playerId)
  return order.url ? { id: order.id, url: order.url } : { status: order.status }
}

export async function shutdown() {
  stop.abort()
  await listening
  shop.close()
}
```

Use your game's authenticated player ID. Create and persist a unique `purchaseId` on your server for each press of Buy. Pass the same ID again after a timeout. The example saves a random reference, recipient, item, price and connection before calling `createCheckout`. It saves the returned order ID before returning the link. If the process stops between those writes, call `buyCape` with the same purchase ID on recovery.

Send the URL only to that player's desktop game. A web game passes the ID to checkout. Anyone with the link can pay, so credit the recipient stored with the order. Show `shop.inventory(playerId)` after delivery. Keep unpaid links and IDs out of logs.

## Confirm delivery

`listen` posts to your handler. Read the original bytes, call `verifyWebhook(rawBody, headers)` and check the game, reference, order ID, chain, contract and list price against the saved purchase. A coupon can lower `paid.units` without changing `price`. The example sells one fixed item. For a draw also check the outcome against the saved list.

In the example the purchase row is the inventory. A transaction records `eventId` and changes that row together. `checkout.granted` gives the item, `checkout.refunded` closes a failed draw without an item, and `refund` reverses a previous grant with a new event ID for the same order. Return HTTP 2xx after commit, including for a duplicate. Any failure leaves delivery pending. If several servers listen, share one transactional database.

For a paid order that has waited too long, `(await payments.getCheckout({ reference })).deliveryFailedAt` gives the Unix time in seconds. It is absent after acknowledgement or a settled refund. Recover the listener and check the saved order before asking the player to pay again.

## Verify and update

For a [release download](https://github.com/playtokenorg/playtoken-payments-node/releases), get `SHA256SUMS` from the same release and run `shasum -a 256 -c SHA256SUMS` in the download directory. Pin the version in your project. Use the latest release for fixes. Check the changelog and test a purchase and refund before updating.

## Help

The [changelog](CHANGELOG.md) lists every version. Report bugs in [Issues](https://github.com/playtokenorg/playtoken-payments-node/issues) and security problems privately through [Security](https://github.com/playtokenorg/playtoken-payments-node/security/advisories/new). Leave secrets and unpaid payment links out of both.

This repository is published from PlayToken's own code with each release, so we can't merge pull requests here directly. When we take a change, it arrives with the next release.

`@playtoken/web` and the PlayToken command line tool belonged to an earlier product that ended in December 2026. They are unmaintained and do not work with this package.

[MIT license](LICENSE.md)
