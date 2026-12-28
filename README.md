# PlayToken Payments for Node

Sell items inside your game from a Node server. Players pay in USDC from their own wallet, and you keep 93% of every sale. Your game keeps its own shop, art and inventory. [PlayToken](https://staging.playtoken.io) takes the payment and tells your server when to hand over the item.

> **PlayToken runs on test money today.** Test USDC has no cash value. Set `site` to `https://staging.playtoken.io` and use an empty test wallet.

It works with a game made in any engine. It needs Node 22 or newer and has no dependencies. It holds your server's secret, so it belongs on a server and never in a browser.

## Install

```bash
npm install https://github.com/playtokenorg/playtoken-payments-node/releases/download/v0.2.0/playtoken-payments-node-0.2.0.tgz
```

## Connect your server

Register the game in [Studio](https://staging.playtoken.io/studio) and copy its ID from Payments. Then run this once:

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

## Take a payment

```js
import { createPlayTokenServer } from "@playtoken/payments"
import { readFileSync } from "node:fs"

const server = createPlayTokenServer({
  site: "https://staging.playtoken.io",
  game: process.env.GAME_ID,
  secret: readFileSync("playtoken-secret", "utf8"),
})

const order = await server.createCheckout({ reference: "sale-1", price: "4.99" })
```

Send `order.url` to a downloaded game, which opens it in the player's browser. A browser game takes `order.id` instead and pays inside the page.

`server.listen(url)` fetches each signed delivery and posts it to your own handler. Check it there with `server.verifyWebhook(rawBody, headers)`. Save the item and the event ID together, because the same delivery can arrive twice. The [guide](https://staging.playtoken.io/docs/) walks through every step.

Moving to PlayToken's live site later changes only `site`, `game` and your secret. The package stays the same.

## Help

The [changelog](CHANGELOG.md) lists every version. Report bugs in [Issues](https://github.com/playtokenorg/playtoken-payments-node/issues) and security problems privately through [Security](https://github.com/playtokenorg/playtoken-payments-node/security/advisories/new). Leave secrets and unpaid payment links out of both.

This repository is published from PlayToken's own code with each release, so we can't merge pull requests here directly. When we take a change, it arrives with the next release.

`@playtoken/web` and the PlayToken command line tool belonged to an earlier product that ended in December 2026. They are unmaintained and do not work with this package.

[MIT license](LICENSE.md)
