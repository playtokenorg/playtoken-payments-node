# PlayToken Payments for Node

Sell items inside your game from a Node server. Players pay in USDC from their own wallet, and you keep 93% of every sale. Your game keeps its own shop, art and inventory. [PlayToken](https://staging.playtoken.io) takes the payment and tells your server when to hand over the item.

> **Staging uses Base Sepolia.** Set `site` to `https://staging.playtoken.io` and use a fresh wallet. USDC on this network has no cash value.

It works with a game made in any engine. It needs Node 22 or newer and has no dependencies. It holds your server's secret, so it belongs on a server and never in a browser.

## Install

```bash
npm install https://github.com/playtokenorg/playtoken-payments-node/releases/download/v0.7.1/playtoken-payments-node-0.7.1.tgz
```

## Connect your server

Register the game in [Studio](https://staging.playtoken.io/studio) and copy its ID from Connection. Then run this once:

```js
import { beginServerConnection } from "@playtoken/payments"
import { writeFileSync } from "node:fs"

const request = await beginServerConnection({
  site: "https://staging.playtoken.io",
  game: process.env.GAME_ID,
})
console.log("Open", request.url, "and match code", request.code)
const { secret } = await request.wait()
writeFileSync("playtoken-secret", secret, { mode: 0o600 })
```

Keep `playtoken-secret` out of source control. PlayToken never shows the secret again. If you lose it, connect again.

## Switch payment environments

The Unity plugin routes new local editor orders to Anvil in **Test** and Base Sepolia in **Live**. Staging uses Base Sepolia. USDC on either network has no cash value. Mainnet is locked. The Unity editor handles setup and selection. Player builds and independent game servers keep their own connection.

For a game already paired with both networks, keep the two approved clients on your server. Use `selectLive` with the paired Base Sepolia profile and current session on the local client. Before each new Live checkout call `authorizeLive` with that selection. Check that the signed request succeeded and the returned site, game ID, chain 84532, store and token match the approval. Only then use the separate staging client with its own credential. If the selection is stale or the service is unavailable, stop. Never fall back to another network. The staging client returns `test` for its environment. Keep the chain ID with each order to identify its network.

Use a unique reference across the game. Record the environment, game, reference, recipient and terms before requesting checkout. Keep both listeners running with separate inventories. Recover the original order by reference on its original connection. Match every signed delivery to the saved order. Commit the event ID and inventory change together before acknowledging, including for refunds.


## Take a payment

```js
import { createPlayTokenServer } from "@playtoken/payments"
import { readFileSync } from "node:fs"

const server = createPlayTokenServer({
  site: "https://staging.playtoken.io",
  game: process.env.GAME_ID,
  secret: readFileSync("playtoken-secret", "utf8"),
})

const order = await server.createCheckout({
  reference: "sale-1",
  price: "4.99",
  name: "Red cape",
  player: "Mia",
})
```

`name` is the item's name and `player` is the player's name in your game. Both are optional, up to 40 letters. The payment then says "Pay $4.99 for Red cape", and a friend who gets the link sees who asked.

Send `order.url` to a downloaded game, which opens it in the player's browser. A browser game takes `order.id` instead and pays inside the page.

The player can also press **Ask someone to pay** there and send the link to someone else. The order then stays open for three days. `buyer` in the event is the wallet that paid, so hand the item to the player you saved with the order.

`server.listen(url)` fetches each signed delivery and posts it to your own handler. Check it there with `server.verifyWebhook(rawBody, headers)`. Save the item and the event ID together, because the same delivery can arrive twice. The event's `type` says what to do:

- `checkout.granted`: hand over the item.
- `checkout.refunded`: a random drop had no result, so the player got the money back. Close the order without an item.
- `refund`: you gave the player their money back in Studio. Take back the item of that `order`.
- `pass`: a monthly pass was paid or is over.

The [guide](https://staging.playtoken.io/docs/) walks through every step.

Moving to PlayToken's live site later changes only `site`, `game` and your secret. The package stays the same.

## Sell a monthly pass

```js
const order = await server.createCheckout({ reference: "pass-1", price: "4.99", pass: "gold-pass", name: "Gold pass" })
```

Start `listen` before you create the first pass. The player signs once and pays the first 30 days. Then PlayToken charges every 30 days, 12 times at most. Your handler gets a `pass` event after every payment and one more when the pass is over:

- `paid` is true while the pass is paid and false when it is over. Save it with the player of your `reference`.
- `pass` is the pass ID, `until` is the end of the paid days in Unix seconds and `order` stays the same for the whole pass.
- A renewal can arrive a moment after `until`, so take the pass away only when `paid` is false.
- To sell the pass to the player again, create a new order with a new reference.

## Help

The [changelog](CHANGELOG.md) lists every version. Report bugs in [Issues](https://github.com/playtokenorg/playtoken-payments-node/issues) and security problems privately through [Security](https://github.com/playtokenorg/playtoken-payments-node/security/advisories/new). Leave secrets and unpaid payment links out of both.

This repository is published from PlayToken's own code with each release, so we can't merge pull requests here directly. When we take a change, it arrives with the next release.

`@playtoken/web` and the PlayToken command line tool belonged to an earlier product that ended in December 2026. They are unmaintained and do not work with this package.

[MIT license](LICENSE.md)
