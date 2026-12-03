const express = require("express");
const router = express.Router();
const { lookupToken, confirmToken } = require("../lib/handoff");

// No login needed: the long random token in the email link is the proof.

// what the confirm page shows
router.get("/:token", async (req, res) => {
  const info = await lookupToken(req.params.token);
  if (!info) return res.status(404).json({ message: "This confirmation link isn't valid." });
  res.json(info);
});

// the person clicked "Confirm"
router.post("/:token/confirm", async (req, res) => {
  try {
    const info = await confirmToken(req.params.token);
    if (!info) return res.status(404).json({ message: "This confirmation link isn't valid." });
    res.json(info);
  } catch (err) {
    console.error("Handoff confirm error:", err.message);
    res.status(500).json({ message: "Could not confirm. Please try again." });
  }
});

module.exports = router;
