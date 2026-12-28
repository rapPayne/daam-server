// This is for ordering FOOD items.
// Reserving tickets is in reservations.router.mjs
import express from 'express';
import { readDatabase, saveDatabase } from '../repository.mjs';
import { sanitizeOrder, isMaskedPan, lastFour } from '../masking.mjs';

const placeOrderRoute = (req, res) => {
  let user = req.user;
  console.log("placing order", req.body);
  // if (!user) {
  //   res.status(403).send("Please log in before trying to place a new order")
  //   return;
  // }
  const db = readDatabase();
  //Process into a real order
  const orderId = getNextOrderId(db.orders)
  //TODO: expiry must be in the future
  //TODO: pretend to validate the credit card (use Luhn's?)
  let card = req.body;
  // A masked card number means "use my saved card"
  if (isMaskedPan(card.pan)) {
    const savedCard = db.users.find(u => u.id === user?.id)?.creditCard;
    if (lastFour(savedCard?.pan) !== lastFour(card.pan)) {
      res.status(400).send("That's not your saved card. Please send the full card number.");
      return;
    }
    card = savedCard;
  }
  const creditCardWithoutCvv = {
    pan: card.pan,
    expiryMonth: card.expiryMonth,
    expiryYear: card.expiryYear,
  }
  const newOrder = {
    id: orderId,
    userId: user?.id,
    orderTime: new Date(),
    location: req.body.location,
    area: req.body.area,
    tax: calculateTax(req.body),
    tip: req.body.tip,
    creditCard: creditCardWithoutCvv,
    status: "new",
    items: (req.body.items ?? req.body.cart ?? []).map(item => ({
      id: item.id,
      itemId: item.itemId, // The menuItem's id
      name: item.name,
      price: item.price,
      notes: item.notes,
      firstName: item.firstName,  // Who this food item is for
    })),
  };
  //Add to the database
  db.orders.push(newOrder);
  saveDatabase(db);
  res.status(200).send({ message: "Order placed", id: orderId });
}

/**
 * Gets a single order by id. Appends the full menuItems to the order.
 */
const getOrderRoute = (req, res) => {
  let user = req.user;
  let orderId = req.params.id;
  console.log(`Gettting a single order ${orderId}. user id is ${user?.id}`);
  if (!user && !req.skipAuth) {
    res.status(403).send("Please log in before trying to view your order")
    return;
  }
  const orders = readDatabase().orders;
  const order = orders.find(o => o.id === +orderId);
  if (!order) {
    res.status(404).send("Order not found");
    return;
  }
  const menuItems = readDatabase().menuItems;
  order.items = order.items?.map(item => ({
    ...menuItems.find(mi => mi.id === item.itemId), ...item  // The order's own values win, such as the price paid
  }));
  if (req.skipAuth || user?.adminUser || user?.isServer || order?.userId === +user?.id)
    res.send(sanitizeOrder(order));
  else {
    res.status(403).send("That's not your order. You can't see it.")
  }
}

/**
 * All orders that are not complete from all users. This is great
 * for managers, servers, and the kitchen.
 */
const getCurrentOrdersRoute = (req, res) => {
  let user = req.user;
  console.log("user id is", user?.id)
  if (!req.skipAuth && !user) {
    res.status(403).send("Please log in before trying to view orders")
    return;
  }
  const orders = readDatabase().orders.filter(o => o.status !== "completed");
  const visibleOrders = (req.skipAuth || user?.adminUser || user?.isServer)
    ? orders
    : orders.filter(o => o.userId === +user?.id);
  res.send(visibleOrders.map(sanitizeOrder));
}

/**
 * Orders for the current user. If the user is an admin user, it
 * returns all orders for all users.
 */
const getOrdersRoute = (req, res) => {
  let user = req.user;
  if (!req.skipAuth && !user) {
    res.status(403).send();
    return;
  }
  const orders = readDatabase().orders;
  const visibleOrders = (req.skipAuth || user?.adminUser || user?.isServer)
    ? orders
    : orders.filter(o => o.userId === +user?.id);
  res.send(visibleOrders.map(sanitizeOrder));
}


const getNextOrderId = (orders) =>
  orders.reduce((prev, curr) => (prev > curr.id) ? prev : curr.id, 0) + 1;

function calculateTax(order) {
  const items = order.items ?? order.cart ?? [];
  // Number() because prices from a form arrive as text, and "5" + "6" is "56"
  const subtotal = items.reduce((sum, item) => sum + Number(item.price ?? 0), 0);
  return +(subtotal * 0.0825).toFixed(2); // 8.25%, rounded to cents
}

// These come last because the functions above must exist first
export const orderRouter = express.Router();
orderRouter.get("/orders", getOrdersRoute);
orderRouter.get("/orders/current", getCurrentOrdersRoute);
orderRouter.get("/orders/:id", getOrderRoute);
orderRouter.post("/placeOrder", placeOrderRoute);
