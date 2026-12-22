const express = require("express");
const router = express.Router();
const prisma = require("../prismaClient");
const supabase = require("../supabaseClient");

// how many listings one person can post in a rolling 24 hours
const DAILY_LIMIT = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

// works out if this user has used up their posts for the day, and if so when they can post again
async function getPostingLimit(userId) {
  // we count the person's listings from the last 24 hours, so a listing
  // they delete stops counting and gives the slot back
  const recent = await prisma.listing.findMany({
    where: {
      sellerId: userId,
      createdAt: { gte: new Date(Date.now() - DAY_MS) },
    },
    orderBy: { createdAt: "asc" },
    select: { createdAt: true },
  });

  if (recent.length < DAILY_LIMIT) {
    return { reached: false, remaining: DAILY_LIMIT - recent.length };
  }

  // they can post again once the oldest of their last 10 listings is 24 hours old
  const blocking = recent[recent.length - DAILY_LIMIT];
  return {
    reached: true,
    remaining: 0,
    limit: DAILY_LIMIT,
    nextPostAt: new Date(blocking.createdAt.getTime() + DAY_MS),
  };
}

// words that don't help tell two items apart when we compare titles
const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "new",
  "used",
  "like",
  "good",
  "set",
  "edition",
  "textbook",
  "book",
  "ed",
  "college",
  "course",
  "great",
  "condition",
  "small",
  "large",
  "free",
  "cheap",
  "sale",
  "selling",
  "barely",
  "works",
  "working",
]);

// turns a title into a list of useful lowercase words
function titleWords(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

// this gets every listing that's currently active in browsing page
router.get("/", async (req, res) => {
  const listings = await prisma.listing.findMany({
    // listings from suspended sellers are hidden
    where: { status: "active", seller: { suspendedAt: null } },
    include: {
      category: true,
      // only the seller's name goes out, never their email or phone
      seller: { select: { name: true } },
      _count: { select: { saves: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  res.json(
    listings.map(({ _count, ...l }) => ({ ...l, saveCount: _count.saves })),
  );
});

// this lists all of the logged in user's own listings (active and sold), for their Profile
// (it has to stay above "/:id" or "mine" would be read as a listing id)
router.get("/mine", async (req, res) => {
  const token = req.headers.authorization?.replace("Bearer ", "");
  if (!token) {
    return res.status(401).json({ message: "Not logged in" });
  }

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return res.status(401).json({ message: "Invalid session" });
  }

  const listings = await prisma.listing.findMany({
    where: { sellerId: data.user.id },
    include: {
      category: true,
      // the paid order for this listing (if it sold), so we can show who bought it
      orderItems: {
        where: { order: { status: "paid" } },
        take: 1,
        select: {
          order: { select: { buyer: { select: { name: true, email: true } } } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  res.json(
    listings.map(({ orderItems, ...listing }) => {
      const buyer = orderItems[0]?.order?.buyer;
      return {
        ...listing,
        // only the buyer's name goes out (their email prefix if they have no name)
        soldTo: buyer ? buyer.name || buyer.email.split("@")[0] : null,
      };
    }),
  );
});

// this tells the logged in user if they have hit the daily posting limit
// (it has to stay above "/:id" or "me" would be read as a listing id)
router.get("/me/limit", async (req, res) => {
  const token = req.headers.authorization?.replace("Bearer ", "");
  if (!token) {
    return res.status(401).json({ message: "Not logged in" });
  }

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return res.status(401).json({ message: "Invalid session" });
  }

  res.json(await getPostingLimit(data.user.id));
});

// this gets one listing by its id, for the listing detail page
router.get("/:id", async (req, res) => {
  const listing = await prisma.listing.findUnique({
    where: { id: Number(req.params.id) },
    include: {
      category: true,
      campus: true,
      // only the seller's name goes out, never their email or phone
      seller: { select: { name: true } },
      _count: { select: { saves: true } },
    },
  });

  if (!listing) return res.status(404).json({ message: "Not found" });
  if (["under_review", "removed"].includes(listing.status)) {
    return res.status(404).json({ message: "Not found" });
  }

  // a suspended seller's listing is treated as gone
  const owner = await prisma.user.findUnique({
    where: { id: listing.sellerId },
    select: { suspendedAt: true },
  });
  if (owner?.suspendedAt) return res.status(404).json({ message: "Not found" });

  const { _count, ...rest } = listing;
  res.json({ ...rest, saveCount: _count.saves });
});

// this finds similar listings (same category, matching title words) at OTHER campuses,
// so a buyer can see if the price is fair. It only reads data, nothing is changed.
router.get("/:id/similar", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id))
    return res.status(404).json({ message: "Not found" });

  const listing = await prisma.listing.findUnique({ where: { id } });
  if (!listing) return res.status(404).json({ message: "Not found" });

  const words = titleWords(listing.title);
  if (words.length === 0) {
    return res.json({
      count: 0,
      min: null,
      max: null,
      average: null,
      items: [],
    });
  }

  const candidates = await prisma.listing.findMany({
    where: {
      status: "active",
      id: { not: id },
      campusId: { not: listing.campusId },
      categoryId: listing.categoryId,
      seller: { suspendedAt: null },
    },
    select: {
      id: true,
      title: true,
      price: true,
      condition: true,
      imageUrl: true,
      createdAt: true,
      campus: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 300,
  });

  // keep the ones that share at least one word with this title, best matches first
  const matches = candidates
    .map((c) => {
      const theirs = new Set(titleWords(c.title));
      return { ...c, shared: words.filter((w) => theirs.has(w)).length };
    })
    .filter((c) => c.shared > 0)
    .sort((a, b) => b.shared - a.shared || b.createdAt - a.createdAt);

  if (matches.length === 0) {
    return res.json({
      count: 0,
      min: null,
      max: null,
      average: null,
      items: [],
    });
  }

  const prices = matches.map((m) => Number(m.price));
  const total = prices.reduce((sum, p) => sum + p, 0);

  res.json({
    count: matches.length,
    min: Math.min(...prices),
    max: Math.max(...prices),
    average: Math.round(total / prices.length),
    items: matches.slice(0, 6).map(({ shared, createdAt, ...item }) => ({
      ...item,
      campusName: item.campus?.name ?? null,
    })),
  });
});

// this creates a new listing from the new listing form
router.post("/", async (req, res) => {
  const token = req.headers.authorization?.replace("Bearer ", "");
  if (!token) {
    return res.status(401).json({ message: "Not logged in" });
  }

  // check if this is a real logged in user
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return res.status(401).json({ message: "Invalid session" });
  }

  // suspended accounts can't post
  const poster = await prisma.user.findUnique({
    where: { id: data.user.id },
    select: { suspendedAt: true },
  });
  if (poster?.suspendedAt) {
    return res.status(403).json({
      code: "ACCOUNT_SUSPENDED",
      message: "Your account is suspended, so you can't post listings",
    });
  }

  // stop people who already posted 10 listings in the last 24 hours
  const limit = await getPostingLimit(data.user.id);
  if (limit.reached) {
    return res.status(429).json({
      message: "You reached your limit, try again in 24 hours",
      nextPostAt: limit.nextPostAt,
    });
  }

  // pull out the fields we need from the new listing form
  // the form sends the category name (like "Textbooks"), curl can still send categoryId
  const {
    title,
    price,
    categoryId,
    categoryName,
    campusId,
    description,
    condition,
    imageUrl,
    location,
  } = req.body;

  // check the required fields are actually there
  if (!title || !price || !(categoryId || categoryName) || !campusId) {
    return res
      .status(400)
      .json({ message: "title, price, a category, and campusId are required" });
  }

  // check the price is a real number above 0 (this also turns "25" into 25)
  const priceNumber = Number(price);
  if (!Number.isInteger(priceNumber) || priceNumber <= 0) {
    return res
      .status(400)
      .json({ message: "price has to be a whole number above 0" });
  }

  // check the category and campus actually exist
  const category = categoryId
    ? await prisma.category.findUnique({ where: { id: Number(categoryId) } })
    : await prisma.category.findUnique({ where: { name: categoryName } });
  if (!category) return res.status(404).json({ message: "Category not found" });

  const campus = await prisma.campus.findUnique({
    where: { id: Number(campusId) },
  });
  if (!campus) return res.status(404).json({ message: "Campus not found" });

  const listing = await prisma.listing.create({
    data: {
      title,
      price: priceNumber,
      categoryId: category.id,
      campusId: campus.id,
      description,
      condition,
      imageUrl,
      location,
      sellerId: data.user.id,
    },
  });

  res.status(201).json(listing);
});

// this edits a listing, only if it's yours and still for sale
router.put("/:id", async (req, res) => {
  const token = req.headers.authorization?.replace("Bearer ", "");
  if (!token) {
    return res.status(401).json({ message: "Not logged in" });
  }

  // check if this is a real logged in user
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return res.status(401).json({ message: "Invalid session" });
  }

  // check if the listing exists
  const listing = await prisma.listing.findUnique({
    where: { id: Number(req.params.id) },
  });
  if (!listing) return res.status(404).json({ message: "Not found" });

  // check if the logged in user owns this listing
  if (listing.sellerId !== data.user.id) {
    return res
      .status(403)
      .json({ message: "You can only edit your own listings" });
  }

  // a sold or removed listing can't be changed
  if (listing.status !== "active") {
    return res
      .status(400)
      .json({ message: "Only listings that are still for sale can be edited" });
  }

  const {
    title,
    price,
    categoryName,
    description,
    condition,
    imageUrl,
    location,
  } = req.body;

  // only the fields that were sent get changed
  const changes = {};

  if (title !== undefined) {
    if (!String(title).trim()) {
      return res.status(400).json({ message: "title can't be empty" });
    }
    changes.title = String(title).trim();
  }

  if (price !== undefined) {
    const priceNumber = Number(price);
    if (!Number.isInteger(priceNumber) || priceNumber <= 0) {
      return res
        .status(400)
        .json({ message: "price has to be a whole number above 0" });
    }
    changes.price = priceNumber;
  }

  if (categoryName !== undefined) {
    const category = await prisma.category.findUnique({
      where: { name: categoryName },
    });
    if (!category) {
      return res.status(404).json({ message: "Category not found" });
    }
    changes.categoryId = category.id;
  }

  // an empty value clears these fields
  if (description !== undefined) changes.description = description || null;
  if (condition !== undefined) changes.condition = condition || null;
  if (location !== undefined) changes.location = location || null;
  if (imageUrl !== undefined) changes.imageUrl = imageUrl || null;

  if (Object.keys(changes).length === 0) {
    return res.status(400).json({ message: "Nothing to change" });
  }

  const updated = await prisma.listing.update({
    where: { id: listing.id },
    data: changes,
  });
  res.json(updated);
});

// this deletes a listing, only if it's yours
router.delete("/:id", async (req, res) => {
  const token = req.headers.authorization?.replace("Bearer ", "");
  if (!token) {
    return res.status(401).json({ message: "Not logged in" });
  }

  // check if this is a real logged in user
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return res.status(401).json({ message: "Invalid session" });
  }

  // check if the listing exists
  const listing = await prisma.listing.findUnique({
    where: { id: Number(req.params.id) },
  });
  if (!listing) return res.status(404).json({ message: "Not found" });

  // check if the logged in user owns this listing
  if (listing.sellerId !== data.user.id) {
    return res
      .status(403)
      .json({ message: "You can only delete your own listings" });
  }

  await prisma.listing.delete({ where: { id: Number(req.params.id) } });
  res.status(204).send();
});

module.exports = router;
