require("dotenv/config");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const http = require("http");
const { Server } = require("socket.io");
const analyticsRouter = require("./routes/analytics");
const ratingRoutes = require("./routes/ratings");
const reportRoutes = require("./routes/reports");
const disputeRoutes = require("./routes/disputes"); // NEW

const authRoutes = require("./routes/auth");
const campusRoutes = require("./routes/campuses");
const listingRoutes = require("./routes/listings");
const messageRoutes = require("./routes/messages");
const dashboardRoutes = require("./routes/dashboard");
const cartRoutes = require("./routes/cart");
const paymentRoutes = require("./routes/payments");
const stripeWebhook = require("./routes/stripeWebhook");
const offerRoutes = require("./routes/offers");
const meetupRoutes = require("./routes/meetups");
const connectRoutes = require("./routes/connect");
const handoffRoutes = require("./routes/handoff");
const { startHandoffJob } = require("./lib/handoff");
const orderRoutes = require("./routes/orders");
const sellerRoutes = require("./routes/sellers");
const savesRoutes = require("./routes/saves");
const followRoutes = require("./routes/follows");
const wantedRoutes = require("./routes/wanted");
const notificationRoutes = require("./routes/notifications"); // NEW
const registerChatSockets = require("./sockets/chat");
const { startCleanupJob } = require("./cleanupMessage/cleanupMessage");
const adminRoutes = require("./routes/admin");

const app = express();

// Render sits behind a proxy, so trust it. Without this every student would look like
// the same IP address and share one rate limit.
app.set("trust proxy", 1);

// basic security headers
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors());

// Stripe's webhook needs the RAW request body, so it has to be registered
// BEFORE express.json() (which would turn the body into an object).
app.post(
  "/payments/webhook",
  express.raw({ type: "application/json" }),
  stripeWebhook,
);

app.use(express.json());

// Rate limits (these go after the Stripe webhook above, so Stripe is never blocked).
// 1) everything: 600 requests per minute per IP, which is plenty for normal use
//    and a whole campus sharing one wifi
app.use(
  rateLimit({
    windowMs: 60 * 1000,
    limit: 600,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Too many requests. Please slow down and try again." },
  }),
);
// 2) sign up / recovery steps (POST only, so /auth/me is not affected): 40 per 15 minutes
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: "Too many attempts. Please wait a few minutes and try again.",
  },
});
app.use("/auth", (req, res, next) =>
  req.method === "POST" ? authLimiter(req, res, next) : next(),
);

app.use("/auth", authRoutes);
app.use("/campuses", campusRoutes);
app.use("/listings", listingRoutes);
app.use("/analytics", analyticsRouter);
app.use("/messages", messageRoutes);
app.use("/dashboard", dashboardRoutes);
app.use("/cart", cartRoutes);
app.use("/payments", paymentRoutes);
app.use("/offers", offerRoutes);
app.use("/meetups", meetupRoutes);
app.use("/connect", connectRoutes);
app.use("/handoff", handoffRoutes);
app.use("/orders", orderRoutes);
app.use("/ratings", ratingRoutes);
app.use("/reports", reportRoutes);
app.use("/reports", disputeRoutes); // NEW
app.use("/sellers", sellerRoutes);
app.use("/saves", savesRoutes);
app.use("/follows", followRoutes);
app.use("/wanted", wantedRoutes);
app.use("/notifications", notificationRoutes); // NEW
app.use("/admin", adminRoutes);

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });
app.set("io", io); // offers + meetups routes use this to push live chat messages
registerChatSockets(io);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Backend running on port ${PORT}`);
  startCleanupJob();
  startHandoffJob(); // refunds + reminders for unconfirmed handoffs
});
