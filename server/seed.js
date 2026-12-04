require('dotenv').config({ path: '../.env' });
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/glamify';
const shade = (name, hex) => ({ name, hex, stock: 20 });
const User = mongoose.model('User', new mongoose.Schema({
  name: String, email: { type: String, unique: true }, password: String, role: { type: String, enum: ['customer', 'admin'], default: 'customer' },
  phone: String, beautyProfile: mongoose.Schema.Types.Mixed, addresses: [mongoose.Schema.Types.Mixed],
  wallet: { balance: { type: Number, default: 0 }, transactions: [mongoose.Schema.Types.Mixed] }
}, { timestamps: true }));
const Product = mongoose.model('Product', new mongoose.Schema({
  brand: String, name: String, sku: { type: String, unique: true }, slug: String, category: String, tags: [String], finish: String, undertone: String,
  skinTypes: [String], shades: [mongoose.Schema.Types.Mixed], ingredients: String, howToUse: String, description: String, mrp: Number, price: Number,
  stock: Number, isNewArrival: Boolean, isFeatured: Boolean, isBogoEligible: Boolean, soldCount: Number, images: [String], bundleItems: [mongoose.Schema.Types.Mixed]
}, { timestamps: true }));
const Coupon = mongoose.model('Coupon', new mongoose.Schema({ code: String, type: String, value: Number, minCart: Number, maxDiscount: Number, expiry: Date, usageLimit: Number, perUserLimit: Number, active: Boolean, stackable: Boolean, usedBy: [mongoose.Schema.Types.Mixed], flashStart: Date, flashEnd: Date }));
const Order = mongoose.model('Order', new mongoose.Schema({
  orderId: { type: String, unique: true }, user: mongoose.Schema.Types.ObjectId, items: [mongoose.Schema.Types.Mixed], address: mongoose.Schema.Types.Mixed,
  paymentMethod: String, paymentStatus: String, status: String, subtotal: Number, discount: Number, couponDiscount: Number, walletCredit: Number, delivery: Number, total: Number,
  estimatedDelivery: Date, guaranteedDelivery: Date, compensated: { type: Boolean, default: false }, timeline: [mongoose.Schema.Types.Mixed], couponCode: String
}, { timestamps: true }));
const Review = mongoose.model('Review', new mongoose.Schema({ product: mongoose.Schema.Types.ObjectId, user: mongoose.Schema.Types.ObjectId, order: mongoose.Schema.Types.ObjectId, rating: Number, title: String, body: String, photos: [String], helpful: [mongoose.Schema.Types.ObjectId] }, { timestamps: true }));
const Newsletter = mongoose.model('Newsletter', new mongoose.Schema({ email: { type: String, unique: true } }, { timestamps: true }));
const Notification = mongoose.model('Notification', new mongoose.Schema({ user: mongoose.Schema.Types.ObjectId, title: String, body: String, read: Boolean }, { timestamps: true }));

const categories = ['Lipsticks', 'Foundations', 'Concealers', 'Eyeliners', 'Mascaras', 'Blushes', 'Highlighters', 'Eyeshadow Palettes', 'Makeup Brushes', 'Primers', 'Compact Powders', 'Makeup Kits & Combos'];
const brands = ['Lakme', 'MAC', 'Maybelline', 'Kay Beauty', 'Sugar', 'Nykaa Cosmetics'];
const finishes = ['Matte', 'Dewy', 'Satin', 'Glossy', 'Shimmer'];
const undertones = ['Warm', 'Cool', 'Neutral'];

async function run() {
  await mongoose.connect(uri);
  await Promise.all([User.deleteMany({}), Product.deleteMany({}), Coupon.deleteMany({}), Order.deleteMany({}), Review.deleteMany({}), Newsletter.deleteMany({}), Notification.deleteMany({})]);

  const adminPassword = await bcrypt.hash('Admin@123', 12);
  const customerPassword = await bcrypt.hash('Customer@123', 12);
  const users = [{ name: 'Glamify Admin', email: 'admin@glamify.com', password: adminPassword, role: 'admin' }];
  for (let i = 1; i <= 9; i++) users.push({ name: i === 1 ? 'Aarohi Sharma' : `Beauty User ${i}`, email: i === 1 ? 'customer@glamify.com' : `customer${i}@glamify.com`, password: customerPassword, role: 'customer', beautyProfile: { skinType: ['oily', 'dry', 'combination'][i % 3], undertone: undertones[i % 3] }, wallet: { balance: i === 1 ? 500 : 0, transactions: [] } });
  const createdUsers = await User.insertMany(users);
  const customer = createdUsers.find(u => u.email === 'customer@glamify.com');

  const products = [];
  for (let c = 0; c < categories.length; c++) {
    for (let n = 1; n <= 3; n++) {
      const brand = brands[(c + n) % brands.length];
      const name = `${brand} ${categories[c].replace(/s$/, '')} ${n}`;
      const mrp = 499 + ((c * 3 + n) * 137);
      const price = Math.round(mrp * (0.78 - (n === 1 ? 0.08 : 0)));
      products.push({
        brand, name, sku: `GLM-${String(c + 1).padStart(2, '0')}-${String(n).padStart(2, '0')}`, slug: name.toLower().replace(/[^a-z0-9]+/g, '-'),
        category: categories[c], tags: [brand.toLowerCase(), categories[c].toLower(), finishes[n % 5].toLowerCase()],
        finish: finishes[n % 5], undertone: undertones[(c + n) % 3], skinTypes: ['oily', 'combination', 'dry', 'normal'], 
        shades: [shade('Rose Nude', '#C9828B'), shade('Warm Coral', '#C95A4B'), shade('Soft Berry', '#803E50')],
        ingredients: 'Vitamin E, nourishing botanical oils and skin-safe pigments.',
        howToUse: 'Apply evenly to clean skin or lips. Build coverage or intensity as desired.',
        description: `A premium ${name.toLowerCase()} designed for effortless, long-lasting beauty.`,
        mrp, price, stock: n === 3 ? 4 : 30 + c, isNewArrival: n === 1 || c > 8, isFeatured: c < 6 || n === 1,
        isBogoEligible: c < 6 && n !== 3, soldCount: 40 + c * 11 + n * 7,
        images: [
          `https://images.unsplash.com/photo-1524504388940-b1c1722653e1?auto=format&fit=crop&w=900&q=80`,
          `https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=900&q=80`,
          `https://images.unsplash.com/photo-1512496015851-a90fb38ba796?auto=format&fit=crop&w=900&q=80`
        ]
      });
    }
  }
  const createdProducts = await Product.insertMany(products);

  const now = new Date();
  const flashEnd = new Date(now.getTime() + 3 * 86400000);
  await Coupon.insertMany([
    { code: 'GLAM10', type: 'percent', value: 10, minCart: 499, maxDiscount: 150, expiry: new Date('2027-12-31'), usageLimit: 10000, perUserLimit: 5, active: true, stackable: false, usedBy: [] },
    { code: 'WELCOME20', type: 'percent', value: 20, minCart: 399, maxDiscount: 250, expiry: new Date('2027-12-31'), usageLimit: 10000, perUserLimit: 1, active: true, stackable: false, usedBy: [] },
    { code: 'BOGO50', type: 'bogo', value: 50, minCart: 0, maxDiscount: 1000, expiry: new Date('2027-12-31'), usageLimit: 10000, perUserLimit: 5, active: true, stackable: false, usedBy: [] },
    { code: 'FLASH15', type: 'percent', value: 15, minCart: 499, maxDiscount: 300, expiry: flashEnd, usageLimit: 1000, perUserLimit: 2, active: true, stackable: false, usedBy: [], flashStart: now, flashEnd }
  ]);

  const statuses = ['Order Placed', 'Confirmed', 'Processing', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'];
  for (let i = 0; i < statuses.length; i++) {
    const p = createdProducts[i % createdProducts.length];
    const date = new Date(now); date.setDate(now.getDate() - (i === 6 ? 1 : 10 - i));
    const guaranteed = new Date(date); guaranteed.setDate(date.getDate() + 7);
    await Order.create({
      orderId: `GLM-${date.toISOString().slice(0, 10).replace(/-/g, '')}-${String(i + 100).padStart(4, '0')}`,
      user: customer._id, items: [{ product: p._id, name: p.name, shade: p.shades[0].name, quantity: 1, price: p.price }],
      address: { name: customer.name, phone: '+919876543210', line1: '24 Rose Avenue', city: 'Chennai', state: 'Tamil Nadu', pin: '600001' },
      paymentMethod: i === 6 ? 'COD' : 'UPI', paymentStatus: i === 6 ? 'Pending' : 'Paid', status: statuses[i],
      subtotal: p.mrp, discount: p.mrp - p.price, couponDiscount: 0, walletCredit: 0, delivery: 49, total: p.price + 49,
      estimatedDelivery: new Date(date.getTime() + 4 * 86400000), guaranteedDelivery: guaranteed,
      timeline: [{ status: statuses[i], at: date }]
    });
  }

  for (let i = 0; i < 60; i++) {
    const product = createdProducts[i % createdProducts.length];
    const user = createdUsers[1 + (i % 9)];
    await Review.create({ product: product._id, user: user._id, rating: [5, 4, 5, 3, 4, 5, 2, 4, 5, 4][i % 10], title: ['Beautiful finish', 'Worth every rupee', 'Good everyday shade', 'Lovely', 'Easy to blend'][i % 5], body: 'Soft texture, easy to apply and the shade looks flattering. Packaging and delivery were excellent.', photos: [], helpful: [] });
  }
  await Newsletter.create({ email: 'beautylover@example.com' });
  console.log(`Seeded ${createdProducts.length} products, ${createdUsers.length} users, 4 coupons, 7 orders and 60 reviews.`);
  await mongoose.disconnect();
}

run().catch(async err => { console.error(err); await mongoose.disconnect(); process.exit(1); });
