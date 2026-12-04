import { useEffect, useMemo, useState } from 'react';
import { BrowserRouter, Link, NavLink, Route, Routes, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import './App.css';

const API = 'http://localhost:5000/api';
const request = async (path, options = {}) => {
  const response = await fetch(API + path, { credentials: 'include', headers: { 'Content-Type': 'application/json', ...options.headers }, ...options });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Something went wrong');
  return data;
};
const rupees = n => `₹${Math.round(n || 0).toLocaleString('en-IN')}`;

function Header({ user, setUser }) {
  const [q, setQ] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const navigate = useNavigate();
  useEffect(() => {
    if (!q.trim()) { setSuggestions([]); return; }
    const timer = setTimeout(async () => { try { setSuggestions((await request(`/products?q=${encodeURIComponent(q)}&limit=5`)).items); } catch {} }, 250);
    return () => clearTimeout(timer);
  }, [q]);
  const logout = async () => { await request('/auth/logout', { method: 'POST' }); setUser(null); navigate('/'); };
  return <><header className="header">
    <Link className="logo" to="/">GLAMIFY</Link>
    <nav className="desktop-nav">
      <NavLink to="/">Home</NavLink><NavLink to="/shop">Shop</NavLink><NavLink to="/categories">Categories</NavLink><NavLink to="/offers">Offers</NavLink><NavLink to="/shop?sort=newest">New Arrivals</NavLink><NavLink to="/about">About Us</NavLink>
    </nav>
    <div className="header-actions">
      <div className="search-box"><input aria-label="Search products" placeholder="Search beauty..." value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && q && navigate(`/shop?q=${encodeURIComponent(q)}`)} />{suggestions.length > 0 && <div className="suggestions">{suggestions.map(p => <Link key={p._id} to={`/product/${p.slug}`} onClick={() => setQ('')}><img src={p.images[0]} alt="" /><span><b>{p.brand}</b><small>{p.name}</small></span></Link>)}</div>}</div>
      {user ? <details className="account-menu"><summary>{user.name?.split(' ')[0] || 'Account'}</summary><div><Link to="/account">My Account</Link>{user.role === 'admin' && <Link to="/admin">Admin</Link>}<button onClick={logout}>Logout</button></div></details> : <Link className="icon-link" to="/login">Account</Link>}
      <Link className="icon-link" to="/wishlist" aria-label="Wishlist">♡</Link><Link className="icon-link" to="/cart" aria-label="Cart">Bag</Link>
    </div>
  </header><button className="mobile-menu" onClick={() => document.querySelector('.desktop-nav')?.classList.toggle('open')}>Menu</button></>;
}

function ProductCard({ product, onAdd }) {
  const [shade, setShade] = useState(product.shades?.[0]);
  const [hover, setHover] = useState(false);
  const [imageError, setImageError] = useState(false);
  const off = product.mrp ? Math.round((1 - product.price / product.mrp) * 100) : 0;
  return <article className="product-card" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
    <Link to={`/product/${product.slug}`} className="card-image"><img src={imageError ? 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=600&q=80' : (hover && product.images[1] ? product.images[1] : shade?.image || product.images[0])} alt={product.name} onError={() => setImageError(true)} />{product.isNewArrival && <span className="badge">New</span>}</Link>
    <div className="card-body"><small>{product.brand}</small><Link to={`/product/${product.slug}`}><h3>{product.name}</h3></Link>
      <div className="swatches">{product.shades?.slice(0, 5).map(s => <button key={s.name} className={shade?.name === s.name ? 'active' : ''} style={{ background: s.hex }} title={s.name} onClick={() => setShade(s)} />)}</div>
      <div className="price"><b>{rupees(product.price)}</b><s>{rupees(product.mrp)}</s><em>{off}% off</em></div>
      <button className="add-btn" onClick={() => onAdd(product, shade?.name)}>Add to Bag</button>
    </div>
  </article>;
}

function Home() {
  const [tab, setTab] = useState('featured');
  const [products, setProducts] = useState([]);
  useEffect(() => { request(`/products?sort=${tab === 'newest' ? 'newest' : 'popularity'}&limit=8`).then(d => setProducts(d.items)).catch(() => {}); }, [tab]);
  const add = async (p, shade) => { try { await request('/cart', { method: 'POST', body: JSON.stringify({ productId: p._id, shade, quantity: 1 }) }); alert('Added to Bag'); } catch (e) { alert(e.message); } };
  return <main>
    <section className="hero"><div><p>NEW SEASON BEAUTY</p><h1>Discover Your Beauty,<br/><i>Express Your Glam.</i></h1><div className="hero-actions"><Link className="primary" to="/shop">Shop Now</Link><Link className="secondary" to="/offers">Explore Offers</Link></div></div></section>
    <section><div className="section-title"><div><small>SHOP YOUR STYLE</small><h2>Shop by Category</h2></div><Link to="/categories">View all</Link></div><div className="category-grid">{['Lipsticks','Foundations','Concealers','Eyeliners','Mascaras','Blushes','Highlighters','Eyeshadow Palettes','Makeup Brushes','Primers','Compact Powders','Makeup Kits & Combos'].map((c, i) => <Link className="category-card" key={c} to={`/category/${encodeURIComponent(c)}`}><div>{i + 1}</div><span>{c}</span></Link>)}</div></section>
    <section><div className="tabs">{[['featured','Trending'],['newest','New Arrivals'],['popular','Best Sellers']].map(([key,label]) => <button className={tab === key ? 'active' : ''} onClick={() => setTab(key)} key={key}>{label}</button>)}</div><div className="product-grid">{products.map(p => <ProductCard key={p._id} product={p} onAdd={add}/>)}</div></section>
    <section className="offer-banner"><div><small>LIMITED TIME</small><h2>Glow More, Spend Less</h2><p>Save up to 20% on your beauty favourites.</p><Link to="/offers" className="primary">Shop the Sale</Link></div></section>
  </main>;
}

function Shop() {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  useEffect(() => { setLoading(true); request(`/products?${params}`).then(d => setData(d)).finally(() => setLoading(false)); }, [params]);
  const setFilter = (key, value) => { const next = new URLSearchParams(params); value ? next.set(key, value) : next.delete(key); next.delete('page'); setParams(next); };
  const add = async (p, shade) => { try { await request('/cart', { method: 'POST', body: JSON.stringify({ productId: p._id, shade, quantity: 1 }) }); alert('Added to Bag'); } catch(e) { alert(e.message); } };
  return <main className="page"><div className="page-heading"><div><small>THE GLAMIFY EDIT</small><h1>{params.get('category') || 'Shop Beauty'}</h1></div><select value={params.get('sort') || 'featured'} onChange={e => setFilter('sort', e.target.value)}><option value="featured">Featured</option><option value="popularity">Popularity</option><option value="priceAsc">Price: Low to High</option><option value="priceDesc">Price: High to Low</option><option value="newest">Newest</option></select></div>
    <div className="shop-layout"><aside className="filters"><h3>Filters</h3><label>Search<input value={params.get('q') || ''} onChange={e => setFilter('q', e.target.value)} /></label><label>Category<select value={params.get('category') || ''} onChange={e => setFilter('category', e.target.value)}><option value="">All categories</option>{['Lipsticks','Foundations','Concealers','Eyeliners','Mascaras','Blushes','Highlighters','Eyeshadow Palettes','Makeup Brushes','Primers','Compact Powders','Makeup Kits & Combos'].map(c => <option key={c}>{c}</option>)}</select></label><label>Finish<select value={params.get('finish') || ''} onChange={e => setFilter('finish', e.target.value)}><option value="">All finishes</option>{['Matte','Dewy','Satin','Glossy','Shimmer'].map(f => <option key={f}>{f}</option>)}</select></label><label><input type="checkbox" checked={params.get('inStock') === 'true'} onChange={e => setFilter('inStock', e.target.checked ? 'true' : '')}/> In stock only</label><button className="secondary" onClick={() => setParams(new URLSearchParams())}>Clear all</button></aside>
    <div>{loading ? <div className="product-grid">{[1,2,3,4].map(i => <div className="skeleton" key={i}/>)}</div> : data.items.length ? <><p className="result-count">{data.total} products</p><div className="product-grid">{data.items.map(p => <ProductCard key={p._id} product={p} onAdd={add}/>)}</div></> : <div className="empty"><h2>No matches found</h2><p>Try clearing filters or searching another beauty essential.</p></div>}</div></div>
  </main>;
}

function Category() { const { slug } = useParams(); return <Shop />; }

function ProductPage() {
  const { slug } = useParams();
  const [p, setP] = useState(null);
  const [shade, setShade] = useState('');
  const [qty, setQty] = useState(1);
  const navigate = useNavigate();
  useEffect(() => { request(`/products/${slug}`).then(d => { setP(d); setShade(d.shades?.[0]?.name || ''); }).catch(() => setP(false)); }, [slug]);
  const add = async (buyNow = false) => { if (!p) return; try { await request('/cart', { method: 'POST', body: JSON.stringify({ productId: p._id, shade, quantity: qty }) }); navigate(buyNow ? '/checkout' : '/cart'); } catch(e) { alert(e.message); } };
  if (p === null) return <main className="page"><div className="skeleton large"/></main>;
  if (!p) return <main className="page empty"><h1>Product unavailable</h1><Link to="/shop">Back to shop</Link></main>;
  const off = Math.round((1-p.price/p.mrp)*100);
  return <main className="page pdp"><div className="gallery">{p.images.map((img,i) => <img key={i} src={img} alt={`${p.name} view ${i+1}`}/>)}</div><div className="pdp-info"><small>{p.brand}</small><h1>{p.name}</h1><p className="sku">SKU: {p.sku}</p><div className="price"><b>{rupees(p.price)}</b><s>{rupees(p.mrp)}</s><em>{off}% off</em></div><span className={p.stock <= 5 ? 'stock low' : 'stock'}>{p.stock === 0 ? 'Out of Stock' : p.stock <= 5 ? `Low Stock · ${p.stock} left` : 'In Stock'}</span>
    <h3>Choose shade</h3><div className="pdp-shades">{p.shades.map(s => <button key={s.name} className={shade === s.name ? 'active' : ''} onClick={() => setShade(s.name)}><i style={{ background:s.hex }}/>{s.name}</button>)}</div>
    <div className="quantity"><button onClick={() => setQty(q => Math.max(1,q-1))}>−</button><span>{qty}</span><button disabled={qty >= Math.min(10,p.stock)} onClick={() => setQty(q => Math.min(10,p.stock,q+1))}>+</button></div>
    <div className="pdp-actions"><button className="primary" disabled={!p.stock} onClick={() => add(false)}>Add to Bag</button><button className="secondary" disabled={!p.stock} onClick={() => add(true)}>Buy Now</button></div>
    <div className="accordion"><details open><summary>Description</summary><p>{p.description}</p></details><details><summary>Key Ingredients</summary><p>{p.ingredients}</p></details><details><summary>How to Use</summary><p>{p.howToUse}</p></details><details><summary>Skin Type Suitability</summary><p>{p.skinTypes.join(', ')}</p></details></div>
  </div></main>;
}

function Cart({ user }) {
  const [items, setItems] = useState([]);
  const [quote, setQuote] = useState(null);
  const [coupon, setCoupon] = useState('');
  const [couponError, setCouponError] = useState('');
  const navigate = useNavigate();
  const load = () => request('/cart').then(setItems).catch(() => setItems([]));
  useEffect(() => { if (user) load(); }, [user]);
  useEffect(() => { if (user) request('/cart/quote', { method:'POST', body: JSON.stringify({ couponCode: coupon }) }).then(setQuote).catch(e => { setQuote(null); if (coupon) setCouponError(e.message); }); }, [items, coupon, user]);
  const remove = async id => { await request(`/cart/${id}`, { method:'DELETE' }); load(); };
  if (!user) return <main className="page auth-page"><div className="auth-card"><h1>Your Glam Bag</h1><p>Login to keep and retrieve your cart across devices.</p><Link className="primary" to="/login">Login to continue</Link></div></main>;
  return <main className="page cart-page"><h1>Shopping Bag</h1>{items.length ? <div className="cart-layout"><div className="cart-lines">{items.map(i => <div className="cart-line" key={i.product._id+i.shade}><img src={i.product.images[0]} alt={i.product.name}/><div><small>{i.product.brand}</small><h3>{i.product.name}</h3><p>{i.shade}</p><b>{rupees(i.product.price)} × {i.quantity}</b></div><button onClick={() => remove(i.product._id)}>Remove</button></div>)}</div><aside className="summary"><h3>Order Summary</h3><div className="coupon-row"><input placeholder="Coupon code" value={coupon} onChange={e => setCoupon(e.target.value.toUpperCase())}/><button onClick={() => setCoupon(coupon)}>Apply</button></div>{couponError && <p className="error">{couponError}</p>}<p><span>Subtotal</span><b>{rupees(quote?.subtotal)}</b></p><p><span>Product Discount</span><b>−{rupees(quote?.productDiscount)}</b></p><p><span>Coupon Discount</span><b>−{rupees(quote?.couponDiscount)}</b></p><p><span>Delivery</span><b>{quote?.delivery ? rupees(quote.delivery) : 'FREE'}</b></p><p className="total"><span>Final Payable</span><b>{rupees(quote?.finalPayable)}</b></p><button className="primary" onClick={() => navigate('/checkout')}>Proceed to Checkout</button></aside></div> : <div className="empty"><h2>Your bag is empty</h2><Link className="primary" to="/shop">Continue Shopping</Link></div>}</main>;
}

function Auth({ mode, setUser }) {
  const [form, setForm] = useState({ name:'', email:'', password:'' });
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const submit = async e => { e.preventDefault(); setError(''); try { const data = await request(`/auth/${mode === 'register' ? 'register' : 'login'}`, { method:'POST', body:JSON.stringify(form) }); setUser(data.user); navigate('/account'); } catch(e) { setError(e.message); } };
  return <main className="page auth-page"><form className="auth-card" onSubmit={submit}><small>{mode === 'register' ? 'JOIN GLAMIFY' : 'WELCOME BACK'}</small><h1>{mode === 'register' ? 'Create your account' : 'Login'}</h1>{mode === 'register' && <input required placeholder="Full name" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/>}<input required type="email" placeholder="Email address" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/><input required type="password" placeholder="Password" value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/>{error && <p className="error">{error}</p>}<button className="primary">{mode === 'register' ? 'Create Account' : 'Login'}</button>{mode === 'login' ? <p>New here? <Link to="/register">Create account</Link></p> : <p>Already have an account? <Link to="/login">Login</Link></p>}</form></main>;
}

function Checkout({ user }) {
  const [address, setAddress] = useState({ name:'', phone:'', line1:'', city:'', state:'', pin:'' });
  const [payment, setPayment] = useState('UPI');
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const place = async e => { e.preventDefault(); setError(''); try { const o = await request('/checkout', { method:'POST', body:JSON.stringify({ address, paymentMethod:payment, idempotencyKey:crypto.randomUUID() }) }); setOrder(o); } catch(e) { setError(e.message); } };
  if (!user) return <main className="page auth-page"><div className="auth-card"><h1>Login to checkout</h1><Link className="primary" to="/login">Login</Link></div></main>;
  if (order) return <main className="page confirmation"><div className="auth-card"><span className="success">✓</span><small>ORDER CONFIRMED</small><h1>{order.orderId}</h1><p>Estimated delivery: {new Date(order.estimatedDelivery).toLocaleDateString('en-IN')}</p><p>Guaranteed delivery: {new Date(order.guaranteedDelivery).toLocaleDateString('en-IN')}</p><button className="primary" onClick={()=>navigate('/account')}>View My Orders</button></div></main>;
  return <main className="page checkout"><h1>Secure Checkout</h1><form className="checkout-grid" onSubmit={place}><section><h2>1. Contact & Address</h2><div className="form-grid"><input required placeholder="Full name" value={address.name} onChange={e=>setAddress({...address,name:e.target.value})}/><input required placeholder="+91 phone" value={address.phone} onChange={e=>setAddress({...address,phone:e.target.value})}/><input required className="wide" placeholder="Address" value={address.line1} onChange={e=>setAddress({...address,line1:e.target.value})}/><input required placeholder="City" value={address.city} onChange={e=>setAddress({...address,city:e.target.value})}/><input required placeholder="State" value={address.state} onChange={e=>setAddress({...address,state:e.target.value})}/><input required placeholder="6-digit PIN" pattern="\d{6}" value={address.pin} onChange={e=>setAddress({...address,pin:e.target.value})}/></div><h2>2. Payment</h2><div className="payment-options">{['UPI','Cards','Net Banking','COD'].map(v => <label key={v}><input type="radio" name="payment" checked={payment===v} onChange={()=>setPayment(v)}/>{v}</label>)}</div>{error && <p className="error">{error}</p>}<button className="primary">Place Order</button></section></form></main>;
}

function Wishlist({ user }) {
  const [items,setItems]=useState([]);
  useEffect(()=>{if(user) request('/wishlist').then(setItems).catch(()=>{})},[user]);
  if(!user) return <main className="page empty"><h1>Save your favourites</h1><Link className="primary" to="/login">Login</Link></main>;
  return <main className="page"><h1>Your Wishlist</h1>{items.length?<div className="product-grid">{items.map(i=>i.product&&<ProductCard key={i.product._id} product={i.product} onAdd={()=>{}}/>)} </div>:<div className="empty"><h2>No saved products yet</h2></div>}</main>;
}

function Account({ user }) {
  const [orders,setOrders]=useState([]);
  useEffect(()=>{if(user) request('/orders').then(setOrders).catch(()=>{})},[user]);
  if(!user) return <main className="page auth-page"><Link className="primary" to="/login">Login</Link></main>;
  return <main className="page account"><h1>My Account</h1><div className="account-layout"><aside><b>{user.name}</b><span>{user.email}</span><Link to="/notifications">Notifications</Link><Link to="/wishlist">Wishlist</Link></aside><section><h2>Recent Orders</h2>{orders.map(o=><article className="order" key={o._id}><div><b>{o.orderId}</b><span>{o.status}</span></div><p>{o.items.map(i=>i.name).join(', ')}</p><b>{rupees(o.total)}</b><Link to={`/track/${o.orderId}`}>Track order</Link></article>)}</section></div></main>;
}

function Admin({ user }) {
  const [stats,setStats]=useState(null);
  const [orders,setOrders]=useState([]);
  useEffect(()=>{if(user?.role==='admin'){request('/admin/stats').then(setStats).catch(()=>{});request('/admin/orders').then(setOrders).catch(()=>{})}},[user]);
  if(user?.role!=='admin') return <main className="page empty"><h1>Admin access required</h1></main>;
  const update = async (id,status) => { await request(`/admin/orders/${id}/status`,{method:'PATCH',body:JSON.stringify({status})}); setOrders(await request('/admin/orders')); };
  return <main className="page admin"><h1>Admin Dashboard</h1>{stats&&<div className="stat-grid"><div><b>{stats.todayOrders}</b><span>Today's Orders</span></div><div><b>{rupees(stats.revenue)}</b><span>Revenue</span></div><div><b>{stats.lowStock.length}</b><span>Low Stock</span></div><div><b>{stats.delayedOrders}</b><span>Delayed Orders</span></div></div>}<h2>Orders</h2><div className="admin-orders">{orders.map(o=><article key={o._id}><b>{o.orderId}</b><span>{o.user?.name}</span><b>{rupees(o.total)}</b><select value={o.status} onChange={e=>update(o._id,e.target.value)}>{['Order Placed','Confirmed','Processing','Shipped','Out for Delivery','Delivered','Cancelled'].map(s=><option key={s}>{s}</option>)}</select></article>)}</div></main>;
}

function Tracking() {
  const { id } = useParams();
  const [order,setOrder]=useState(null);
  useEffect(()=>{if(id)request(`/orders/${id}`).then(setOrder).catch(()=>{})},[id]);
  if(!order) return <main className="page empty"><h1>Order not found</h1></main>;
  const stages=['Order Placed','Confirmed','Processing','Shipped','Out for Delivery','Delivered'];
  const current=Math.max(0,stages.indexOf(order.status));
  return <main className="page tracking"><h1>{order.orderId}</h1>{order.compensated&&<div className="compensation">Delivery guarantee compensation has been credited to the wallet.</div>}<div className="timeline">{stages.map((s,i)=><div className={i<=current?'done':''} key={s}><i>{i<=current?'✓':''}</i><span>{s}</span></div>)}</div><p>Estimated: {new Date(order.estimatedDelivery).toLocaleDateString('en-IN')}</p><p>Guaranteed: {new Date(order.guaranteedDelivery).toLocaleDateString('en-IN')}</p></main>;
}

function SimplePage({ title, children }) { return <main className="page simple"><h1>{title}</h1>{children}</main>; }
function Offers() { const [coupons,setCoupons]=useState([]); useEffect(()=>{request('/admin/coupons').then(setCoupons).catch(()=>setCoupons([{code:'GLAM10',value:10,minCart:499,maxDiscount:150,expiry:'2027-12-31'},{code:'WELCOME20',value:20,minCart:399,maxDiscount:250,expiry:'2027-12-31'},{code:'BOGO50',type:'bogo',minCart:0,expiry:'2027-12-31'}]))},[]); return <main className="page"><h1>Offers & Combos</h1><section className="offer-banner sale"><div><small>FLASH SALE</small><h2>Beauty favourites, 15% off</h2></div></section><div className="coupon-grid">{coupons.map(c=><article key={c.code}><b>{c.code}</b><p>{c.type==='bogo'?'Buy 1, get the 2nd at 50% off':`${c.value}% off · Min ₹${c.minCart} · Max ₹${c.maxDiscount}`}</p><button onClick={()=>navigator.clipboard.writeText(c.code)}>Copy code</button></article>)}</div></main>; }
function Contact(){const[done,setDone]=useState(false);const[form,setForm]=useState({name:'',email:'',subject:'',message:''});const submit=async e=>{e.preventDefault();await request('/contact',{method:'POST',body:JSON.stringify(form)});setDone(true)};return<main className="page"><h1>Contact Us</h1>{done?<div className="success">Thank you! Our beauty team will get back to you.</div>:<form className="contact-form" onSubmit={submit}><input required placeholder="Name" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/><input required type="email" placeholder="Email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/><input required placeholder="Subject" value={form.subject} onChange={e=>setForm({...form,subject:e.target.value})}/><textarea required minLength="10" placeholder="How can we help?" value={form.message} onChange={e=>setForm({...form,message:e.target.value})}/><button className="primary">Send Message</button></form>}</main>}

function Categories(){const cats=['Lipsticks','Foundations','Concealers','Eyeliners','Mascaras','Blushes','Highlighters','Eyeshadow Palettes','Makeup Brushes','Primers','Compact Powders','Makeup Kits & Combos'];return<main className="page"><h1>Shop by Category</h1><div className="category-grid">{cats.map(c=><Link className="category-card" key={c} to={`/category/${encodeURIComponent(c)}`}><span>{c}</span></Link>)}</div></main>}
function Notifications({user}){const[n,setN]=useState([]);useEffect(()=>{if(user)request('/notifications').then(setN)},[user]);return<main className="page"><h1>Notifications</h1>{n.map(i=><article className="notification" key={i._id}><b>{i.title}</b><p>{i.body}</p></article>)}</main>}

export default function App() {
  const [user,setUser]=useState(null);
  useEffect(()=>{request('/auth/me').then(d=>setUser(d.user)).catch(()=>{})},[]);
  return <BrowserRouter><Header user={user} setUser={setUser}/><Routes>
    <Route path="/" element={<Home/>}/><Route path="/shop" element={<Shop/>}/><Route path="/categories" element={<Categories/>}/><Route path="/category/:slug" element={<Shop/>}/><Route path="/product/:slug" element={<ProductPage/>}/><Route path="/cart" element={<Cart user={user}/>}/><Route path="/wishlist" element={<Wishlist user={user}/>}/><Route path="/checkout" element={<Checkout user={user}/>}/><Route path="/login" element={<Auth mode="login" setUser={setUser}/>}/><Route path="/register" element={<Auth mode="register" setUser={setUser}/>}/><Route path="/account" element={<Account user={user}/>}/><Route path="/notifications" element={<Notifications user={user}/>}/><Route path="/admin" element={<Admin user={user}/>}/><Route path="/track/:id" element={<Tracking/>}/><Route path="/offers" element={<Offers/>}/><Route path="/contact" element={<Contact/>}/><Route path="/about" element={<SimplePage title="About GLAMIFY"><p>We make discovery, shade matching and confident beauty shopping beautifully simple.</p></SimplePage>}/><Route path="/faq" element={<SimplePage title="FAQ"><p><b>Where do you ship?</b><br/>Across India.</p></SimplePage>}/><Route path="/shipping" element={<SimplePage title="Shipping & Delivery"><p>Free delivery on orders above ₹499. Estimated delivery is 3–5 days with a 7-day guarantee.</p></SimplePage>}/><Route path="/returns" element={<SimplePage title="Returns & Exchanges"><p>Eligible items can be returned or exchanged within 7 days of delivery.</p></SimplePage>}/><Route path="*" element={<main className="page empty"><h1>404 — Beauty not found</h1><Link to="/">Go Home</Link></main>}/>
  </Routes><footer><div><b className="logo">GLAMIFY</b><p>Discover Your Beauty, Express Your Glam.</p></div><div><b>Explore</b><Link to="/shop">Shop</Link><Link to="/offers">Offers</Link><Link to="/about">About Us</Link></div><div><b>Help</b><Link to="/contact">Contact</Link><Link to="/shipping">Shipping</Link><Link to="/returns">Returns</Link><Link to="/faq">FAQ</Link></div></footer></BrowserRouter>;
}
