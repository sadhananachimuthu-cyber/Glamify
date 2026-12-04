require('dotenv').config({ path: '../.env' });
const express = require('express');
const mongoose = require('mongoose');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const helmet = require('helmet');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const cron = require('node-cron');

const app = express();
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173', credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/glamify';
mongoose.connect(mongoUri).then(() => console.log('MongoDB connected')).catch(err => console.error('MongoDB connection error:', err.message));

const userSchema = new mongoose.Schema({
  name: String, email: { type: String, unique: true }, password: String, role: { type: String, enum: ['customer', 'admin'], default: 'customer' },
  phone: String, beautyProfile: { skinType: String, undertone: String }, addresses: [{ label: String, name: String, phone: String, line1: String, line2: String, city: String, state: String, pin: String, isDefault: Boolean }],
  wallet: { balance: { type: Number, default: 0 }, transactions: [{ amount: Number, type: String, reason: String, expiresAt: Date, createdAt: { type: Date, default: Date.now } }] },
  resetToken: String, resetExpires: Date
}, { timestamps: true });
const User = mongoose.model('User', userSchema);

const shadeSchema = new mongoose.Schema({ name: String, hex: String, image: String, stock: Number });
const productSchema = new mongoose.Schema({
  brand: String, name: String, sku: { type: String, unique: true }, slug: String, category: String, tags: [String], finish: String, undertone: String,
  skinTypes: [String], shades: [shadeSchema], ingredients: String, howToUse: String, description: String, mrp: Number, price: Number,
  stock: Number, isNewArrival: Boolean, isFeatured: Boolean, isBogoEligible: Boolean, soldCount: { type: Number, default: 0 }, images: [String],
  bundleItems: [{ product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' }, quantity: Number }]
}, { timestamps: true });
productSchema.index({ name: 'text', brand: 'text', category: 'text', tags: 'text' });
const Product = mongoose.model('Product', productSchema);

const cartSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', unique: true, sparse: true },
  items: [{ product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' }, shade: String, quantity: Number, isBundle: Boolean }]
});
const Cart = mongoose.model('Cart', cartSchema);
const Wishlist = mongoose.model('Wishlist', new mongoose.Schema({ user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', unique: true }, items: [{ product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' }, shade: String }] }));

const couponSchema = new mongoose.Schema({
  code: String, type: String, value: Number, minCart: Number, maxDiscount: Number, expiry: Date, usageLimit: Number, perUserLimit: Number,
  active: { type: Boolean, default: true }, stackable: { type: Boolean, default: false }, usedBy: [{ user: mongoose.Schema.Types.ObjectId, count: Number }],
  flashStart: Date, flashEnd: Date
});
const Coupon = mongoose.model('Coupon', couponSchema);

const orderSchema = new mongoose.Schema({
  orderId: { type: String, unique: true }, user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, items: [{ product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' }, name: String, shade: String, quantity: Number, price: Number }],
  address: mongoose.Schema.Types.Mixed, paymentMethod: String, paymentStatus: { type: String, default: 'Pending' }, status: { type: String, default: 'Order Placed' },
  subtotal: Number, discount: Number, couponDiscount: Number, walletCredit: Number, delivery: Number, total: Number, couponCode: String,
  estimatedDelivery: Date, guaranteedDelivery: Date, compensated: { type: Boolean, default: false }, idempotencyKey: String,
  timeline: [{ status: String, at: { type: Date, default: Date.now } }]
}, { timestamps: true });
const Order = mongoose.model('Order', orderSchema);
const Review = mongoose.model('Review', new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' }, user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
  rating: Number, title: String, body: String, photos: [String], helpful: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }]
}, { timestamps: true }));
const Notification = mongoose.model('Notification', new mongoose.Schema({ user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, title: String, body: String, read: { type: Boolean, default: false } }, { timestamps: true }));
const Newsletter = mongoose.model('Newsletter', new mongoose.Schema({ email: { type: String, unique: true } }, { timestamps: true }));
const Contact = mongoose.model('Contact', new mongoose.Schema({ name: String, email: String, subject: String, message: String }, { timestamps: true }));
const Audit = mongoose.model('Audit', new mongoose.Schema({ user: mongoose.Schema.Types.ObjectId, action: String, details: mongoose.Schema.Types.Mixed }, { timestamps: true }));

const authCookie = (res, token) => res.cookie('glamify_token', token, { httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === 'true', maxAge: 7 * 86400000 });
const sign = user => jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET || 'dev-secret', { expiresIn: '7d' });
const optionalAuth = async (req, res, next) => { if (!req.cookies.glamify_token) return next(); try { const payload = jwt.verify(req.cookies.glamify_token, process.env.JWT_SECRET || 'dev-secret'); req.user = await User.findById(payload.id); } catch {} next(); };
const requireAuth = async (req, res, next) => { await optionalAuth(req, res, () => req.user ? next() : res.status(401).json({ error: 'Please login' })); };
const requireAdmin = (req, res, next) => req.user?.role === 'admin' ? next() : res.status(403).json({ error: 'Admin access required' });

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
app.use(optionalAuth);

app.post('/api/auth/register', authLimiter, async (req, res) => {
  const schema = z.object({ name: z.string().min(2), email: z.string().email(), password: z.string().regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/) });
  const parsed = schema.safeParse(req.body); if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { name, email, password } = parsed.data;
  if (await User.findOne({ email })) return res.status(409).json({ error: 'Email already registered' });
  const user = await User.create({ name, email, password: await bcrypt.hash(password, 12) });
  authCookie(res, sign(user)); res.json({ user: { id: user._id, name, email, role: user.role } });
});
app.post('/api/auth/login', authLimiter, async (req, res) => {
  const schema = z.object({ email: z.string().email(), password: z.string().min(1) });
  const parsed = schema.safeParse(req.body); if (!parsed.success) return res.status(400).json({ error: 'Invalid credentials' });
  const user = await User.findOne({ email: parsed.data.email });
  if (!user || !(await bcrypt.compare(parsed.data.password, user.password))) return res.status(401).json({ error: 'Invalid email or password' });
  authCookie(res, sign(user)); res.json({ user: { id: user._id, name: user.name, email: user.email, role: user.role, beautyProfile: user.beautyProfile } });
});
app.post('/api/auth/logout', (req, res) => res.clearCookie('glamify_token').json({ ok: true }));
app.get('/api/auth/me', requireAuth, (req, res) => res.json({ user: req.user }));

app.get('/api/products', async (req, res) => {
  const { page = 1, limit = 12, category, brand, finish, undertone, minRating, q, sort = 'featured', inStock } = req.query;
  const filter = {};
  if (category) filter.category = { $in: String(category).split(',') };
  if (brand) filter.brand = { $in: String(brand).split(',') };
  if (finish) filter.finish = { $in: String(finish).split(',') };
  if (undertone) filter.undertone = undertone;
  if (q) filter.$text = { $search: q };
  if (inStock === 'true') filter.stock = { $gt: 0 };
  const sortMap = { popularity: { soldCount: -1 }, priceAsc: { price: 1 }, priceDesc: { price: -1 }, newest: { createdAt: -1 }, featured: { isFeatured: -1 } };
  const [items, total] = await Promise.all([Product.find(filter).sort(sortMap[sort] || sortMap.featured).skip((+page - 1) * +limit).limit(+limit), Product.countDocuments(filter)]);
  res.json({ items, total, page: +page, pages: Math.ceil(total / +limit) });
});
app.get('/api/products/:slug', async (req, res) => {
  const product = await Product.findOne({ slug: req.params.slug });
  if (!product) return res.status(404).json({ error: 'Product not found' });
  res.json(product);
});
app.get('/api/categories', async (req, res) => res.json(await Product.distinct('category')));

app.get('/api/cart', requireAuth, async (req, res) => {
  const cart = await Cart.findOne({ user: req.user._id }).populate('items.product');
  res.json(cart?.items || []);
});
app.post('/api/cart', requireAuth, async (req, res) => {
  const schema = z.object({ productId: z.string(), shade: z.string().optional(), quantity: z.number().int().min(1).max(10).default(1) });
  const parsed = schema.safeParse(req.body); if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const product = await Product.findById(parsed.data.productId); if (!product) return res.status(404).json({ error: 'Product not found' });
  if (product.stock < parsed.data.quantity) return res.status(400).json({ error: 'Not enough stock' });
  let cart = await Cart.findOne({ user: req.user._id }) || await Cart.create({ user: req.user._id, items: [] });
  const existing = cart.items.find(i => i.product.toString() === parsed.data.productId && i.shade === (parsed.data.shade || ''));
  if (existing) existing.quantity = Math.min(existing.quantity + parsed.data.quantity, 10, product.stock); else cart.items.push({ product: product._id, shade: parsed.data.shade || '', quantity: parsed.data.quantity });
  await cart.save(); res.json(cart.items);
});
app.delete('/api/cart/:productId', requireAuth, async (req, res) => { const cart = await Cart.findOne({ user: req.user._id }); if (cart) { cart.items = cart.items.filter(i => i.product.toString() !== req.params.productId); await cart.save(); } res.json(cart?.items || []); });

app.get('/api/wishlist', requireAuth, async (req, res) => { const list = await Wishlist.findOne({ user: req.user._id }).populate('items.product'); res.json(list?.items || []); });
app.post('/api/wishlist', requireAuth, async (req, res) => { const { productId, shade } = req.body; let list = await Wishlist.findOne({ user: req.user._id }) || await Wishlist.create({ user: req.user._id, items: [] }); if (!list.items.some(i => i.product.toString() === productId)) list.items.push({ product: productId, shade }); await list.save(); res.json(list.items); });

app.post('/api/newsletter', async (req, res) => { const schema = z.object({ email: z.string().email() }); const parsed = schema.safeParse(req.body); if (!parsed.success) return res.status(400).json({ error: 'Enter a valid email' }); try { await Newsletter.create({ email: parsed.data.email }); res.json({ ok: true }); } catch { res.status(409).json({ error: 'You are already subscribed' }); } });
app.post('/api/contact', async (req, res) => { const schema = z.object({ name: z.string().min(2), email: z.string().email(), subject: z.string().min(2), message: z.string().min(10) }); const parsed = schema.safeParse(req.body); if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message }); await Contact.create(parsed.data); res.json({ ok: true }); });

const calculateCart = async (items) => {
  let subtotal = 0, productDiscount = 0, bogoDiscount = 0;
  const priced = [];
  for (const item of items) { const product = await Product.findById(item.product); if (!product) continue; const price = product.price; const line = price * item.quantity; subtotal += product.mrp * item.quantity; productDiscount += (product.mrp - price) * item.quantity; priced.push({ product, shade: item.shade, quantity: item.quantity }); }
  const bogo = priced.filter(i => i.product.isBogoEligible).sort((a, b) => a.product.price - b.product.price);
  let remainingPairs = 0; for (const i of bogo) remainingPairs += Math.floor(i.quantity / 2); bogoDiscount = Math.min(remainingPairs * bogo[0]?.product.price * .5 || 0, subtotal);
  return { subtotal, productDiscount, bogoDiscount };
};
app.post('/api/cart/quote', requireAuth, async (req, res) => {
  const cart = await Cart.findOne({ user: req.user._id }).populate('items.product'); if (!cart) return res.json({ subtotal: 0, total: 0, delivery: 0 });
  const base = await calculateCart(cart.items);
  let couponDiscount = 0;
  if (req.body.couponCode) {
    const coupon = await Coupon.findOne({ code: req.body.couponCode.toUpperCase(), active: true });
    if (!coupon) return res.status(400).json({ error: 'Invalid coupon code' });
    if (coupon.expiry < new Date()) return res.status(400).json({ error: 'Coupon has expired' });
    const charged = base.subtotal - base.productDiscount;
    if (charged < coupon.minCart) return res.status(400).json({ error: `Minimum cart value is ₹${coupon.minCart}` });
    if (coupon.code === 'BOGO50') couponDiscount = base.bogoDiscount;
    else couponDiscount = coupon.type === 'percent' ? Math.min(charged * coupon.value / 100, coupon.maxDiscount) : Math.min(coupon.value, coupon.maxDiscount);
  }
  const delivery = base.subtotal - base.productDiscount - couponDiscount - base.bogoDiscount >= 499 ? 0 : 49;
  const walletCredit = req.body.useWallet ? Math.min(req.user.wallet?.balance || 0, Math.max(0, base.subtotal - base.productDiscount - couponDiscount - base.bogoDiscount + delivery)) : 0;
  const finalSubtotal = base.subtotal - base.productDiscount;
  const total = Math.max(0, finalSubtotal - couponDiscount - base.bogoDiscount + delivery - walletCredit);
  res.json({ ...base, couponDiscount, walletCredit, delivery, finalPayable: total, gstIncluded: true });
});

app.post('/api/checkout', requireAuth, async (req, res) => {
  const schema = z.object({ address: z.object({ name: z.string(), phone: z.string().regex(/^(\+91)?[6-9]\d{9}$/), line1: z.string(), city: z.string(), state: z.string(), pin: z.string().regex(/^\d{6}$/) }), paymentMethod: z.enum(['UPI', 'Cards', 'Net Banking', 'COD']), couponCode: z.string().optional(), useWallet: z.boolean().optional(), idempotencyKey: z.string().optional() });
  const parsed = schema.safeParse(req.body); if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  if (parsed.data.idempotencyKey) { const existing = await Order.findOne({ idempotencyKey: parsed.data.idempotencyKey, user: req.user._id }); if (existing) return res.json(existing); }
  const cart = await Cart.findOne({ user: req.user._id }).populate('items.product'); if (!cart?.items.length) return res.status(400).json({ error: 'Cart is empty' });
  const quote = await (async () => { const base = await calculateCart(cart.items); let couponDiscount = 0; if (parsed.data.couponCode) { const c = await Coupon.findOne({ code: parsed.data.couponCode.toUpperCase(), active: true }); if (c && c.expiry >= new Date()) couponDiscount = c.code === 'BOGO50' ? base.bogoDiscount : Math.min(base.subtotal * c.value / 100, c.maxDiscount); } const charged = base.subtotal - base.productDiscount - couponDiscount - base.bogoDiscount; const delivery = charged >= 499 ? 0 : 49; const walletCredit = parsed.data.useWallet ? Math.min(req.user.wallet.balance || 0, charged + delivery) : 0; return { ...base, couponDiscount, delivery, walletCredit, total: charged + delivery - walletCredit }; })();
  if (parsed.data.paymentMethod === 'COD' && quote.total > 5000) return res.status(400).json({ error: 'COD is not available above ₹5000' });
  for (const item of cart.items) { const updated = await Product.findOneAndUpdate({ _id: item.product._id, stock: { $gte: item.quantity } }, { $inc: { stock: -item.quantity, soldCount: item.quantity } }); if (!updated) return res.status(409).json({ error: `Insufficient stock for ${item.product.name}` }); }
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const orderId = `GLM-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${suffix}`;
  const now = new Date(), estimated = new Date(now); estimated.setDate(now.getDate() + 4); const guaranteed = new Date(now); guaranteed.setDate(now.getDate() + 7);
  const order = await Order.create({ orderId, user: req.user._id, items: cart.items.map(i => ({ product: i.product._id, name: i.product.name, shade: i.shade, quantity: i.quantity, price: i.product.price })), address: parsed.data.address, paymentMethod: parsed.data.paymentMethod, paymentStatus: parsed.data.paymentMethod === 'COD' ? 'Pending' : 'Paid', status: 'Order Placed', subtotal: quote.subtotal, discount: quote.productDiscount, couponDiscount: quote.couponDiscount, walletCredit: quote.walletCredit, delivery: quote.delivery, total: quote.total, couponCode: parsed.data.couponCode?.toUpperCase(), estimatedDelivery: estimated, guaranteedDelivery: guaranteed, idempotencyKey: parsed.data.idempotencyKey, timeline: [{ status: 'Order Placed', at: now }] });
  if (quote.walletCredit) { req.user.wallet.balance -= quote.walletCredit; req.user.wallet.transactions.push({ amount: -quote.walletCredit, type: 'debit', reason: 'Checkout' }); await req.user.save(); }
  cart.items = []; await cart.save();
  await Notification.create({ user: req.user._id, title: 'Order confirmed', body: `Order ${order.orderId} has been placed.` });
  res.status(201).json(order);
});
app.get('/api/orders', requireAuth, async (req, res) => res.json(await Order.find({ user: req.user._id }).sort({ createdAt: -1 })));
app.get('/api/orders/:id', requireAuth, async (req, res) => { const o = await Order.findOne({ orderId: req.params.id, user: req.user._id }); if (!o) return res.status(404).json({ error: 'Order not found' }); res.json(o); });

app.get('/api/notifications', requireAuth, async (req, res) => res.json(await Notification.find({ user: req.user._id }).sort({ createdAt: -1 })));
app.post('/api/notifications/read', requireAuth, async (req, res) => { await Notification.updateMany({ user: req.user._id, read: false }, { read: true }); res.json({ ok: true }); });

app.get('/api/reviews/:productId', async (req, res) => res.json(await Review.find({ product: req.params.productId }).populate('user', 'name').sort({ createdAt: -1 })));
app.post('/api/reviews', requireAuth, async (req, res) => {
  const schema = z.object({ productId: z.string(), orderId: z.string(), rating: z.number().int().min(1).max(5), title: z.string().optional(), body: z.string().min(5) });
  const parsed = schema.safeParse(req.body); if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const order = await Order.findOne({ orderId: parsed.data.orderId, user: req.user._id, status: 'Delivered', 'items.product': parsed.data.productId }); if (!order) return res.status(403).json({ error: 'Only delivered purchasers can review this product' });
  const existing = await Review.findOne({ product: parsed.data.productId, user: req.user._id, order: order._id }); if (existing) return res.status(409).json({ error: 'You already reviewed this product for this order' });
  const review = await Review.create({ product: parsed.data.productId, order: order._id, user: req.user._id, rating: parsed.data.rating, title: parsed.data.title, body: parsed.data.body }); res.status(201).json(review);
});

app.get('/api/admin/stats', requireAuth, requireAdmin, async (req, res) => {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const todayOrders = await Order.countDocuments({ createdAt: { $gte: today } });
  const revenue = await Order.aggregate([{ $match: { paymentStatus: 'Paid' } }, { $group: { _id: null, total: { $sum: '$total' } } }]);
  const lowStock = await Product.find({ stock: { $lte: 5 } }).limit(20);
  res.json({ todayOrders, revenue: revenue[0]?.total || 0, lowStock, delayedOrders: await Order.countDocuments({ guaranteedDelivery: { $lt: new Date() }, status: { $nin: ['Delivered', 'Cancelled'] } }) });
});
app.get('/api/admin/orders', requireAuth, requireAdmin, async (req, res) => res.json(await Order.find().populate('user', 'name email').sort({ createdAt: -1 })));
app.patch('/api/admin/orders/:id/status', requireAuth, requireAdmin, async (req, res) => {
  const allowed = ['Order Placed', 'Confirmed', 'Processing', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'];
  const schema = z.object({ status: z.enum(allowed) });
  const parsed = schema.safeParse(req.body); if (!parsed.success) return res.status(400).json({ error: 'Invalid status' });
  const order = await Order.findById(req.params.id); if (!order) return res.status(404).json({ error: 'Order not found' });
  order.status = parsed.data.status; order.timeline.push({ status: parsed.data.status, at: new Date() }); await order.save();
  await Notification.create({ user: order.user, title: 'Order status updated', body: `${order.orderId} is now ${parsed.data.status}.` });
  await Audit.create({ user: req.user._id, action: 'order.status', details: { orderId: order.orderId, status: parsed.data.status } });
  res.json(order);
});
app.get('/api/admin/coupons', requireAuth, requireAdmin, async (req, res) => res.json(await Coupon.find()));
app.post('/api/admin/coupons', requireAuth, requireAdmin, async (req, res) => { const coupon = await Coupon.create(req.body); await Audit.create({ user: req.user._id, action: 'coupon.create', details: { code: coupon.code } }); res.status(201).json(coupon); });

cron.schedule('*/15 * * * *', async () => {
  const late = await Order.find({ guaranteedDelivery: { $lt: new Date() }, status: { $nin: ['Delivered', 'Cancelled'] }, compensated: false });
  for (const order of late) {
    const credit = Math.max(200, order.total * .1);
    const user = await User.findById(order.user); if (!user) continue;
    user.wallet.balance = (user.wallet.balance || 0) + credit;
    user.wallet.transactions.push({ amount: credit, type: 'credit', reason: `Delivery guarantee: ${order.orderId}`, expiresAt: new Date(Date.now() + 90 * 86400000) });
    await user.save(); order.compensated = true; await order.save();
    await Notification.create({ user: user._id, title: '₹' + credit.toFixed(0) + ' wallet credit', body: `Added for delayed order ${order.orderId}.` });
  }
});

fs.mkdirSync(path.join(__dirname, 'uploads'), { recursive: true });
const upload = multer({ dest: path.join(__dirname, 'uploads'), limits: { fileSize: 2 * 1024 * 1024, files: 3 }, fileFilter: (req, file, cb) => cb(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) });
app.post('/api/reviews/upload', requireAuth, upload.array('photos', 3), (req, res) => res.json({ paths: (req.files || []).map(f => `/uploads/${f.filename}`) }));

app.use((req, res) => res.status(404).json({ error: 'API route not found' }));
const port = process.env.PORT || 5000;
app.listen(port, () => console.log(`GLAMIFY API listening on ${port}`));
