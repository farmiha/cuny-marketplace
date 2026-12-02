const express = require("express");
const router = express.Router();
const prisma = require("../prismaClient");
const stripe = require("../lib/stripe");
const requireAuth = require("../middleware/requireAuth");
const { releasePendingPayouts } = require("../lib/payouts");

router.use(requireAuth);

// Stripe requires an https address here, even while testing (see setup note)
const FRONTEND = process.env.FRONTEND_URL || "https://localhost:5173";

// Start (or continue) payout setup. Stripe hosts the whole form, so we never
// see or store the seller's bank or ID details. Returns a Stripe URL to open.
router.post("/onboard", async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user) return res.status(404).json({ message: "User not found" });

    let accountId = user.stripeAccountId;
    if (!accountId) {
      // Stripe now requires the newer "Accounts v2" API for new Connect platforms
      const account = await stripe.v2.core.accounts.create({
        contact_email: user.email,
        identity: { country: "US" },
        dashboard: "express",
        defaults: {
          responsibilities: {
            fees_collector: "application",
            losses_collector: "application",
          },
        },
        configuration: {
          recipient: {
            capabilities: {
              stripe_balance: { stripe_transfers: { requested: true } },
            },
          },
        },
        metadata: { userId: user.id },
      });
      accountId = account.id;
      await prisma.user.update({
        where: { id: user.id },
        data: { stripeAccountId: accountId },
      });
    }

    const link = await stripe.v2.core.accountLinks.create({
      account: accountId,
      use_case: {
        type: "account_onboarding",
        account_onboarding: {
          return_url: `${FRONTEND}/profile?payouts=done`,
          refresh_url: `${FRONTEND}/profile?payouts=retry`,
        },
      },
    });
    res.json({ url: link.url });
  } catch (err) {
    console.error("Connect onboard error:", err.message);
    res.status(500).json({ message: "Could not start payout setup." });
  }
});

// Where does my payout setup stand? Asks Stripe directly, saves the answer,
// and pays out any sales that were waiting on this seller.
router.get("/status", async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user?.stripeAccountId) {
      return res.json({ connected: false, payoutsEnabled: false, detailsSubmitted: false });
    }

    const account = await stripe.v2.core.accounts.retrieve(user.stripeAccountId, {
      include: ["configuration.recipient"],
    });
    const transfers =
      account.configuration?.recipient?.capabilities?.stripe_balance?.stripe_transfers;
    const payoutsEnabled = transfers?.status === "active";

    if (payoutsEnabled !== user.payoutsEnabled) {
      await prisma.user.update({
        where: { id: user.id },
        data: { payoutsEnabled },
      });
    }
    if (payoutsEnabled) await releasePendingPayouts(user.id);

    res.json({
      connected: true,
      payoutsEnabled,
      detailsSubmitted: payoutsEnabled,
    });
  } catch (err) {
    console.error("Connect status error:", err.message);
    res.status(500).json({ message: "Could not check payout status." });
  }
});

// Link to the seller's own Stripe dashboard (payout history, bank details).
router.post("/dashboard-link", async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user?.stripeAccountId) {
      return res.status(400).json({ message: "Set up payouts first." });
    }
    const link = await stripe.accounts.createLoginLink(user.stripeAccountId);
    res.json({ url: link.url });
  } catch (err) {
    console.error("Connect dashboard link error:", err.message);
    res.status(500).json({ message: "Could not open your Stripe dashboard." });
  }
});

module.exports = router;