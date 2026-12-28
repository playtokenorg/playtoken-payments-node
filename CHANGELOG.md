# Changelog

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
