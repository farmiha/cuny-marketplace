const nodemailer = require("nodemailer");

// Sends mail through a Gmail account using an "app password".
// Set EMAIL_USER and EMAIL_PASS in backend/.env. Without them emails are
// just printed in the terminal, so local testing still works.
const transporter =
  process.env.EMAIL_USER && process.env.EMAIL_PASS
    ? nodemailer.createTransport({
        service: "gmail",
        auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
      })
    : null;

async function sendEmail({ to, subject, html }) {
  if (!transporter) {
    console.log(`[email not configured] to=${to} subject="${subject}"`);
    return;
  }
  try {
    await transporter.sendMail({
      from: `CUNY MarketPlace <${process.env.EMAIL_USER}>`,
      to,
      subject,
      html,
    });
  } catch (err) {
    // an email problem must never break a payment
    console.error("Email failed:", err.message);
  }
}

module.exports = { sendEmail };
