const prisma = require("../prismaClient");
const stripe = require("./stripe");

// Platform fee taken from each sale, in percent. Starts at 0 (sellers get 100%).
// To charge one later, set PLATFORM_FEE_PERCENT=5 in backend/.env
const FEE_PERCENT = Number(process.env.PLATFORM_FEE_PERCENT || 0);

// Pays sellers for a PAID order. The buyer paid us once; here we send each
// seller their share. Sellers who haven't set up payouts yet are skipped and
// get paid later by releasePendingPayouts() as soon as they finish setup.
// Safe to call many times: items that already have a transferId are skipped,
// and Stripe's idempotency key stops a double transfer.
async function payoutOrder(orderId) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: true },
  });
  if (!order || order.status !== "paid" || !order.stripePaymentIntentId) return;

  // only items BOTH the buyer and the seller confirmed get paid out
  const unpaid = order.items.filter(
    (i) =>
      !i.transferId &&
      !i.refundedAt &&
      i.buyerConfirmedAt &&
      i.sellerConfirmedAt,
  );
  if (unpaid.length === 0) return;

  // group the unpaid items by seller
  const bySeller = {};
  for (const item of unpaid) {
    (bySeller[item.sellerId] ||= []).push(item);
  }

  // the charge the transfers are paid from
  const pi = await stripe.paymentIntents.retrieve(order.stripePaymentIntentId);
  const chargeId =
    typeof pi.latest_charge === "string"
      ? pi.latest_charge
      : pi.latest_charge?.id;

  // if a promo code lowered the total, every seller's share shrinks by the same ratio
  const ratio =
    order.subtotalCents > 0 ? order.totalCents / order.subtotalCents : 1;

  for (const [sellerId, items] of Object.entries(bySeller)) {
    const seller = await prisma.user.findUnique({
      where: { id: sellerId },
      select: { stripeAccountId: true, payoutsEnabled: true },
    });
    if (!seller?.stripeAccountId || !seller.payoutsEnabled) continue; // not set up yet

    const gross = items.reduce((sum, i) => sum + i.priceCents, 0);
    const afterPromo = Math.round(gross * ratio);
    const amount = afterPromo - Math.round((afterPromo * FEE_PERCENT) / 100);
    if (amount <= 0) continue;

    try {
      const transfer = await stripe.transfers.create(
        {
          amount,
          currency: "usd",
          destination: seller.stripeAccountId,
          transfer_group: `order_${order.id}`,
          source_transaction: chargeId,
          metadata: { orderId: String(order.id), sellerId },
        },
        { idempotencyKey: `order-${order.id}-seller-${sellerId}` },
      );
      await prisma.orderItem.updateMany({
        where: { id: { in: items.map((i) => i.id) } },
        data: { transferId: transfer.id, paidOutAt: new Date() },
      });
    } catch (err) {
      // one seller failing must not stop the others; it is retried next time
      console.error(
        `Payout failed for order ${order.id}, seller ${sellerId}:`,
        err.message,
      );
    }
  }
}

// Called when a seller finishes setup: pay out everything that was waiting.
async function releasePendingPayouts(sellerId) {
  const waiting = await prisma.orderItem.findMany({
    where: {
      sellerId,
      transferId: null,
      refundedAt: null,
      buyerConfirmedAt: { not: null },
      sellerConfirmedAt: { not: null },
      order: { status: "paid" },
    },
    select: { orderId: true },
    distinct: ["orderId"],
  });
  for (const { orderId } of waiting) {
    await payoutOrder(orderId);
  }
}

module.exports = { payoutOrder, releasePendingPayouts };
