const crypto = require("crypto");
const prisma = require("../prismaClient");
const stripe = require("./stripe");
const { sendEmail } = require("./email");
const { payoutOrder } = require("./payouts");

const HANDOFF_DAYS = Number(process.env.HANDOFF_DAYS || 7);
// address used in the emails' confirm links (your real site once deployed)
const FRONTEND = process.env.APP_URL || "http://localhost:5173";
const token = () => crypto.randomBytes(24).toString("hex");
const money = (c) => `$${(c / 100).toFixed(2)}`;

const linkList = (items, tokenField) =>
  items
    .map(
      (i) =>
        `<li>${i.title} (${money(i.priceCents)}) &ndash; <a href="${FRONTEND}/confirm/${i[tokenField]}">Confirm this item</a></li>`,
    )
    .join("");

// Called once an order is PAID. Sets the deadline, makes the secret links and
// emails both sides. Safe to call again: it does nothing the second time.
async function startHandoff(orderId) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: true },
  });
  if (!order || order.status !== "paid" || order.confirmDeadline) return;

  const deadline = new Date(Date.now() + HANDOFF_DAYS * 24 * 60 * 60 * 1000);
  await prisma.order.update({
    where: { id: orderId },
    data: { confirmDeadline: deadline },
  });
  for (const item of order.items) {
    await prisma.orderItem.update({
      where: { id: item.id },
      data: { buyerToken: token(), sellerToken: token() },
    });
  }

  const items = await prisma.orderItem.findMany({ where: { orderId } });
  const when = deadline.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
  });

  const buyer = await prisma.user.findUnique({ where: { id: order.buyerId } });
  if (buyer) {
    await sendEmail({
      to: buyer.email,
      subject: "Your CUNY MarketPlace order: confirm when you get your item",
      html: `<p>Thanks for your purchase! Your payment is held safely until you and the seller both confirm the handoff.</p>
             <p>After you meet and get your item, confirm below:</p><ul>${linkList(items, "buyerToken")}</ul>
             <p>Please confirm by <b>${when}</b>. If it isn't confirmed by both sides by then, you are refunded automatically.</p>`,
    });
  }

  const bySeller = {};
  for (const i of items) (bySeller[i.sellerId] ||= []).push(i);
  for (const [sellerId, sellerItems] of Object.entries(bySeller)) {
    const seller = await prisma.user.findUnique({ where: { id: sellerId } });
    if (!seller) continue;
    await sendEmail({
      to: seller.email,
      subject: "You made a sale on CUNY MarketPlace",
      html: `<p>Good news, your item sold! The buyer's payment is held safely. You get paid once you and the buyer both confirm the handoff.</p>
             <p>After you hand over the item, confirm below:</p><ul>${linkList(sellerItems, "sellerToken")}</ul>
             <p>Please confirm by <b>${when}</b>. If it isn't confirmed by both sides by then, the buyer is refunded and the item goes back on sale.</p>`,
    });
  }
}

// What the confirm page shows before the person clicks the button.
async function lookupToken(tok) {
  const item = await prisma.orderItem.findFirst({
    where: { OR: [{ buyerToken: tok }, { sellerToken: tok }] },
  });
  if (!item) return null;
  const role = item.buyerToken === tok ? "buyer" : "seller";
  const confirmed =
    role === "buyer" ? item.buyerConfirmedAt : item.sellerConfirmedAt;
  return {
    title: item.title,
    role,
    confirmed: Boolean(confirmed),
    refunded: Boolean(item.refundedAt),
    bothConfirmed: Boolean(item.buyerConfirmedAt && item.sellerConfirmedAt),
  };
}

// The person clicked "Confirm". When BOTH sides have, the seller gets paid.
async function confirmToken(tok) {
  const item = await prisma.orderItem.findFirst({
    where: { OR: [{ buyerToken: tok }, { sellerToken: tok }] },
  });
  if (!item) return null;
  if (item.refundedAt) return lookupToken(tok);

  const role = item.buyerToken === tok ? "buyer" : "seller";
  const field = role === "buyer" ? "buyerConfirmedAt" : "sellerConfirmedAt";
  if (!item[field]) {
    await prisma.orderItem.update({
      where: { id: item.id },
      data: { [field]: new Date() },
    });
  }

  const fresh = await prisma.orderItem.findUnique({ where: { id: item.id } });
  if (fresh.buyerConfirmedAt && fresh.sellerConfirmedAt) {
    await payoutOrder(fresh.orderId); // only pays items confirmed by both sides
  }
  return lookupToken(tok);
}

// Refund ONE item to the buyer, put it back on sale, tell both people.
async function refundItem(item, order) {
  if (item.refundedAt || item.transferId) return;
  const ratio =
    order.subtotalCents > 0 ? order.totalCents / order.subtotalCents : 1;
  const amount = Math.round(item.priceCents * ratio);
  if (amount > 0 && order.stripePaymentIntentId) {
    await stripe.refunds.create(
      { payment_intent: order.stripePaymentIntentId, amount },
      { idempotencyKey: `refund-item-${item.id}` },
    );
  }
  await prisma.orderItem.update({
    where: { id: item.id },
    data: { refundedAt: new Date() },
  });
  await prisma.listing.updateMany({
    where: { id: item.listingId, status: "sold" },
    data: { status: "active", soldAt: null },
  });

  const [buyer, seller] = await Promise.all([
    prisma.user.findUnique({ where: { id: order.buyerId } }),
    prisma.user.findUnique({ where: { id: item.sellerId } }),
  ]);
  if (buyer) {
    await sendEmail({
      to: buyer.email,
      subject: "Refund issued for your CUNY MarketPlace order",
      html: `<p>The handoff for <b>${item.title}</b> wasn't confirmed by both sides in time, so we refunded ${money(amount)} to your original payment method. It can take 5 to 10 days to show up.</p>`,
    });
  }
  if (seller) {
    await sendEmail({
      to: seller.email,
      subject: "Sale canceled on CUNY MarketPlace",
      html: `<p>The handoff for <b>${item.title}</b> wasn't confirmed by both sides in time, so the buyer was refunded and your listing is back on sale.</p>`,
    });
  }
}

// Runs every hour: reminders 24h before the deadline, refunds after it.
async function runHandoffChecks() {
  const now = new Date();

  // 1) overdue and not confirmed by both sides -> refund
  const overdue = await prisma.order.findMany({
    where: { status: "paid", confirmDeadline: { lt: now } },
    include: { items: true },
  });
  for (const order of overdue) {
    for (const item of order.items) {
      if (item.refundedAt || item.transferId) continue;
      if (item.buyerConfirmedAt && item.sellerConfirmedAt) continue; // waiting on seller payout setup, not a refund case
      try {
        await refundItem(item, order);
      } catch (err) {
        console.error(`Refund failed for item ${item.id}:`, err.message);
      }
    }
  }

  // 2) 24h reminder to whoever hasn't confirmed yet
  const soon = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const dueSoon = await prisma.order.findMany({
    where: {
      status: "paid",
      reminderSentAt: null,
      confirmDeadline: { gt: now, lt: soon },
    },
    include: { items: true },
  });
  for (const order of dueSoon) {
    await prisma.order.update({
      where: { id: order.id },
      data: { reminderSentAt: now },
    });
    for (const item of order.items) {
      if (item.refundedAt) continue;
      const todo = [];
      if (!item.buyerConfirmedAt)
        todo.push({ id: order.buyerId, tok: item.buyerToken });
      if (!item.sellerConfirmedAt)
        todo.push({ id: item.sellerId, tok: item.sellerToken });
      for (const t of todo) {
        const u = await prisma.user.findUnique({ where: { id: t.id } });
        if (!u || !t.tok) continue;
        await sendEmail({
          to: u.email,
          subject: "Reminder: confirm your CUNY MarketPlace handoff",
          html: `<p>Less than 24 hours left to confirm <b>${item.title}</b>. If both sides haven't confirmed, the buyer is refunded.</p>
                 <p><a href="${FRONTEND}/confirm/${t.tok}">Confirm now</a></p>`,
        });
      }
    }
  }
}

function startHandoffJob() {
  const run = () =>
    runHandoffChecks().catch((e) =>
      console.error("Handoff check failed:", e.message),
    );
  setTimeout(run, 30 * 1000);
  setInterval(run, 60 * 60 * 1000);
}

module.exports = {
  startHandoff,
  confirmToken,
  lookupToken,
  runHandoffChecks,
  startHandoffJob,
};
