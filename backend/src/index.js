require("dotenv/config");
const express = require("express");
const cors = require("cors");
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
app.use(cors());

// Stripe's webhook needs the RAW request body, so it has to be registered
// BEFORE express.json() (which would turn the body into an object).
app.post(
  "/payments/webhook",
  express.raw({ type: "application/json" }),
  stripeWebhook,
);

app.use(express.json());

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
