import { randomUUID } from "node:crypto"
import { once } from "node:events"
import { createServer } from "node:http"
import { DatabaseSync } from "node:sqlite"

export function openShop(file, { game, chain, contract }, payments) {
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS purchases (
      game TEXT NOT NULL, intent TEXT NOT NULL, recipient TEXT NOT NULL,
      reference TEXT NOT NULL UNIQUE, checkout TEXT UNIQUE,
      chain INTEGER NOT NULL, contract TEXT NOT NULL, price TEXT NOT NULL,
      item TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending',
      PRIMARY KEY (game, intent)
    );
    CREATE TABLE IF NOT EXISTS receipts (
      game TEXT NOT NULL, event TEXT NOT NULL, PRIMARY KEY (game, event)
    );
  `)

  async function buy(intent, recipient) {
    db.prepare(`INSERT INTO purchases (game, intent, recipient, reference, chain, contract, price, item)
      VALUES (?, ?, ?, ?, ?, ?, '4.99', 'Red cape') ON CONFLICT (game, intent) DO NOTHING`)
      .run(game, intent, recipient, randomUUID(), chain, contract)
    const sale = db.prepare("SELECT * FROM purchases WHERE game = ? AND intent = ?").get(game, intent)
    if (sale.recipient !== recipient || sale.chain !== chain || sale.contract !== contract)
      throw Error("This purchase belongs to another player or connection.")
    const order = await payments.createCheckout({ reference: sale.reference, price: sale.price, name: sale.item })
    if (order.reference !== sale.reference || order.price !== sale.price || !order.id)
      throw Error("Check the original order.")
    const saved = db.prepare(`UPDATE purchases SET checkout = ?
      WHERE reference = ? AND (checkout IS NULL OR checkout = ?)`).run(order.id, sale.reference, order.id)
    if (saved.changes !== 1) throw Error("The order ID changed.")
    return order
  }

  function save(event) {
    db.exec("BEGIN IMMEDIATE")
    try {
      const sale = db.prepare("SELECT * FROM purchases WHERE game = ? AND reference = ?").get(game, event.reference)
      if (!sale || event.game !== game || !sale.checkout || event.order !== sale.checkout ||
          event.chain !== sale.chain || event.contract !== sale.contract || event.price !== sale.price || event.outcome)
        throw Error("Delivery does not match the saved order.")
      const receipt = db.prepare("INSERT INTO receipts VALUES (?, ?) ON CONFLICT DO NOTHING").run(game, event.eventId)
      if (receipt.changes) {
        let state
        if (event.type === "checkout.granted" && sale.state === "pending") state = "owned"
        else if (event.type === "checkout.refunded" && sale.state === "pending") state = "closed"
        else if (event.type === "refund" && sale.state === "owned") state = "returned"
        else throw Error("Unexpected inventory change.")
        db.prepare("UPDATE purchases SET state = ? WHERE reference = ?").run(state, sale.reference)
      }
      db.exec("COMMIT")
    } catch (error) {
      db.exec("ROLLBACK")
      throw error
    }
  }

  async function listen(signal) {
    const handler = createServer(async (request, response) => {
      try {
        const chunks = []
        let size = 0
        for await (const chunk of request) {
          size += chunk.length
          if (size > 1024 * 1024) throw Error("Delivery too large.")
          chunks.push(chunk)
        }
        save(payments.verifyWebhook(Buffer.concat(chunks), request.headers))
        response.writeHead(204).end()
      } catch {
        response.writeHead(503).end()
      }
    })
    handler.listen(0, "127.0.0.1")
    await once(handler, "listening")
    try {
      await payments.listen("http://127.0.0.1:" + handler.address().port, {
        signal,
        onError: () => console.warn("Delivery pending. Check the game server."),
      })
    } finally {
      await new Promise((resolve) => handler.close(resolve))
    }
  }

  function inventory(recipient) {
    return db.prepare("SELECT item FROM purchases WHERE game = ? AND recipient = ? AND state = 'owned'")
      .all(game, recipient).map((row) => row.item)
  }

  return { buy, inventory, listen, close: () => db.close() }
}
