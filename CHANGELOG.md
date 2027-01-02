# Changelog

## 0.8.2

Add a working SQLite inventory example for purchases, retries and refunds. Show how to install the reviewed version when the npm tag is behind.

## 0.8.1

- One order that your game cannot save no longer slows down the orders after it. `listen` asks for the next order after half a second, and PlayToken offers the refused one again about 15 seconds later.
- You can run more than one game server for one game. PlayToken gives each order to one of them at a time.

## 0.8.0

- PlayToken sells no monthly passes for now, so `createCheckout` takes no `pass`. No `pass` event arrives. Fixed items and random drops work as before.
- One connection for one game. `createPlayTokenServer` takes no `environment`, and `selectTest`, `selectLive`, `selectSimulation`, `prepareSimulation`, `authorizeLive`, `testProfile` and `editorStatus` are gone. An event has no `environment`.

## 0.7.2

- When PlayToken is down, every call says "PlayToken did not answer. Try again." instead of a network or JSON parser error. The original error is in `cause`.

## 0.7.1

Clarify which network handles checkout and how the editor selection relates to staging.

## 0.7.0

Add signed editor selection and order authorization for the paired Base Sepolia profile in a local sandbox.

## 0.6.0

- Pair a single game once. Call `prepareSimulation` once on a local sandbox and use `selectSimulation` to switch. Bind the simulation listener with `environment: "simulation"`. Real payments remain locked.

## 0.5.0 (unreleased)

- Select a paired Test connection for one editor session with `selectTest`. Read it back with `editorStatus` and pass the confirmed selection to new orders.

## 0.4.0

- The payment names the item. Give `createCheckout` a `name`, and players read "Pay $4.99 for Red cape". Without it they read "Pay $4.99 in" and the name of your game.
- Give it the `player` too, and a friend who is asked to pay sees who asked. Both are optional, up to 40 letters.

## 0.3.0

- Give a player their money back from Sales in Studio, and your server hears about it. The new `refund` event names the sale's `order` and `reference` and carries its own `eventId`. It comes after the sale was delivered.
- PlayToken sends `refund` only to servers on this version. Handle it before you update: take the item back, or answer with a 2xx to leave it with the player.
- Players can ask someone else to pay with a link that works for three days. Your server changes nothing. `expires` in `getCheckout` is then three days away, and `buyer` in the event is the wallet that paid.
- `getCheckout` returns the status `returned` for a refunded sale.
- Sell a monthly pass. Give `createCheckout` a `pass`, the player signs once and PlayToken charges every 30 days, 12 times at most. The `pass` event arrives after every payment and when the pass is over, and its `paid` says which.

## 0.2.0

Version 0.1.0 stops working with PlayToken. Update, then connect your game server once more.

- One secret replaces the private key, the public key and the verification key. PlayToken creates it when you approve the server, and your server saves that one value.
- `beginServerConnection` takes the site and the game ID, and `wait` returns the `secret`. `generateMerchantKeys` is gone.
- Requests and deliveries are signed with HMAC-SHA256.
- Linking a player to one wallet is gone, with `beginLink`, `completeLink` and the `player` value. Your saved order says who gets the item.

## 0.1.0

First public release.

- Create the server's keys and connect them to a game in Studio.
- Create orders with a set price or a random drop.
- Receive signed deliveries and read settlements.
