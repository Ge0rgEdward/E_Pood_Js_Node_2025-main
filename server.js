// server.js
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { readFile, writeFile, mkdir } from "fs/promises";
import axios from "axios";
import session from "express-session"

const app = express();

app.use(express.json());

app.use(
  session({
    secret: process.env.SESSION_SECRET || "dimbulimbu_vaheta_mind",
    resave: false,
    saveUninitialized: true,
    cookie: { maxAge: 1000 * 60 * 60 * 24 * 7 }, // 7 päeva
  })
);

const PORT = process.env.PORT || 5173;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Minu projekt
const PROJECT_DIR = path.join(__dirname, "project");


const DATA_DIR = path.join(__dirname, "data");
const PRODUCTS_FILE = path.join(DATA_DIR, "products.json");
const FAVORITES_FILE = path.join(DATA_DIR, "favorites.json");

// Staatilised failid 
app.use(express.static(PROJECT_DIR));
app.use("/views", express.static(path.join(__dirname, "views")));
app.use("/constructors", express.static(path.join(__dirname, "constructors")));

// kontrollib kas fail on tühi või puudu 
async function isFileEmpty(filePath) {
  try {
    const raw = await readFile(filePath, "utf-8");
    return !raw.trim();
  } catch {
    return true; 
  }
}

// tõmbab FakeStore API-st ja salvestab faili 
async function fetchAndSaveProducts() {
  const response = await axios.get("https://fakestoreapi.com/products");
  const products = response.data;

  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(PRODUCTS_FILE, JSON.stringify(products, null, 2), "utf-8");

  return products;
}

async function readFavoritesFile() {
  try {
    const raw = await readFile(FAVORITES_FILE, "utf-8");
    const obj = raw.trim() ? JSON.parse(raw) : {};
    return obj && typeof obj === "object" ? obj : {};
  } catch {
    return {};
  }
}

async function writeFavoritesFile(favsObj) {
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(FAVORITES_FILE, JSON.stringify(favsObj, null, 2), "utf-8");
}

function normalizeProductId(productId) {
  return String(productId);
}

async function getProducts() {
  const empty = await isFileEmpty(PRODUCTS_FILE);

  if (empty) {
    console.log("products.json tühi: laen FakeStore API-st");
    return await fetchAndSaveProducts();
  }

  const raw = await readFile(PRODUCTS_FILE, "utf-8");
  return JSON.parse(raw);
}


// API: tagastab kõik tooted 
app.get("/api/products", async (req, res) => {
  try {
    const products = await getProducts();

    const category = req.query.category?.trim();
    const filtered =
      category && category !== "all"
        ? products.filter((p) => p.category === category)
        : products;

    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.status(200).json(filtered);
  } catch (err) {
    console.error(err);
    res
      .status(500)
      .json({ error: "Andmete lugemine ebaõnnestus", details: err.message });
  }
});

app.get("/api/products/category/:category", async (req, res) => {
  try {
    const category = req.params.category;
    const products = await getProducts();
    const filtered = products.filter((p) => p.category === category);
    res.json(filtered);
  } catch (err) {
    res.status(500).json({ error: "Category filter failed", details: err.message });
  }
});

app.get("/api/products/:id", async (req, res) => {
  try {
    const id = String(req.params.id);
    const products = await getProducts();

    const product = products.find((p) => String(p.id) === id);
    if (!product) return res.status(404).json({ error: "Product not found" });

    res.json(product);
  } catch (err) {
    res.status(500).json({ error: "Product read failed", details: err.message });
  }
});

app.get("/api/categories", async (req, res) => {
  try {
    const products = await getProducts();
    const categories = Array.from(new Set(products.map((p) => p.category))).sort();
    res.json(categories);
  } catch (err) {
    res.status(500).json({ error: "Categories read failed", details: err.message });
  }
});

app.get("/api/favorites/:userID", async (req, res) => {
  try {
    const { userID } = req.params;
    const favs = await readFavoritesFile();
    const list = Array.isArray(favs[userID]) ? favs[userID] : [];
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: "Favorites read failed", details: err.message });
  }
});

app.post("/api/favorites/:userID/:productId", async (req, res) => {
  try {
    const { userID, productId } = req.params;
    const pid = normalizeProductId(productId);

    const favs = await readFavoritesFile();
    const list = Array.isArray(favs[userID]) ? favs[userID] : [];

    if (!list.includes(pid)) list.push(pid);

    favs[userID] = list;
    await writeFavoritesFile(favs);

    res.status(201).json({ ok: true, favorites: list });
  } catch (err) {
    res.status(500).json({ error: "Favorite add failed", details: err.message });
  }
});


app.delete("/api/favorites/:userID/:productId", async (req, res) => {
  try {
    const { userID, productId } = req.params;
    const pid = normalizeProductId(productId);

    const favs = await readFavoritesFile();
    const list = Array.isArray(favs[userID]) ? favs[userID] : [];

    const next = list.filter((x) => x !== pid);
    favs[userID] = next;

    await writeFavoritesFile(favs);

    res.json({ ok: true, favorites: next });
  } catch (err) {
    res.status(500).json({ error: "Favorite delete failed", details: err.message });
  }
});

app.post("/api/favorites/:userID", async (req, res) => {
  try {
    const { userID } = req.params;

    // Ootame body kujul: { favorites: ["1","2"] } või ["1","2"]
    const incoming = Array.isArray(req.body)
      ? req.body
      : Array.isArray(req.body?.favorites)
      ? req.body.favorites
      : [];

    const normalized = Array.from(
      new Set(incoming.map((x) => normalizeProductId(x)))
    );

    const favs = await readFavoritesFile();
    favs[userID] = normalized;
    await writeFavoritesFile(favs);

    res.status(200).json({ ok: true, favorites: normalized });
  } catch (err) {
    res.status(500).json({ error: "Favorites update failed", details: err.message });
  }
});



// API: Uuendab  
app.get("/api/fetch-products", async (req, res) => {
  try {
    const products = await fetchAndSaveProducts();
    res.status(200).json({ message: "Andmed uuendatud ja salvestatud", count: products.length });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Andmete laadimine ebaõnnestus", details: err.message });
  }
});

// Fallback ainult lehe route’idele 
app.get("*", (req, res) => {
  if (req.path.includes(".")) return res.status(404).end();
  res.sendFile(path.join(PROJECT_DIR, "index.html"));
});

app.get("/api/session/user", (req, res) => {
  res.json({ userId: req.session.userId || null });
});

app.post("/api/session/user", (req, res) => {
  const { userId } = req.body || {};
  req.session.userId = userId || null;
  res.json({ ok: true, userId: req.session.userId });
});

app.listen(PORT, () => {
  console.log(`✅ Server töötab: http://localhost:${PORT}`);
});
