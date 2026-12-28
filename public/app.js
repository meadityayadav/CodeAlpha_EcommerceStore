const app = document.getElementById('app');
let products = [];
let cart = JSON.parse(localStorage.getItem('cart') || '{}');
let user = JSON.parse(localStorage.getItem('user') || 'null');

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function api(url, body) {
  const res = await fetch('/api/' + url, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (user?.token || '') },
    body: body && JSON.stringify(body)
  });
  const data = await res.json();
  if (res.status === 401 && url === 'orders') { setUser(null); location.hash = '#/account'; }
  if (!res.ok) throw new Error(data.error);
  return data;
}

function saveCart() {
  localStorage.setItem('cart', JSON.stringify(cart));
  document.getElementById('count').textContent = Object.values(cart).reduce((a, b) => a + b, 0);
}
function setUser(u) {
  user = u;
  localStorage.setItem('user', JSON.stringify(u));
  document.getElementById('account').textContent = u ? u.name : 'Login';
}
function addToCart(id) { cart[id] = Math.min((cart[id] || 0) + 1, 20); saveCart(); }
function changeQty(id, d) {
  cart[id] = Math.min(cart[id] + d, 20);
  if (cart[id] < 1) delete cart[id];
  saveCart(); render();
}

const views = {
  home: () => `<h1>Products</h1><div class="grid">${products.map(p => `
    <div class="card">
      <div class="icon">${p.icon}</div>
      <h3><a href="#/product/${p.id}">${p.name}</a></h3>
      <div class="row"><strong>₹${p.price}</strong><button onclick="addToCart(${p.id})">Add to cart</button></div>
    </div>`).join('')}</div>`,

  product: id => {
    const p = products.find(x => x.id == id);
    if (!p) return '<p>Product not found.</p>';
    return `<div class="card"><div class="icon">${p.icon}</div><h1>${p.name}</h1>
      <p>${p.description}</p><h2>₹${p.price}</h2>
      <button onclick="addToCart(${p.id})">Add to cart</button></div>`;
  },

  cart: () => {
    const items = products.filter(p => cart[p.id]);
    if (!items.length) return '<p>Your cart is empty. <a href="#/">Browse products</a></p>';
    const total = items.reduce((s, p) => s + p.price * cart[p.id], 0);
    return `<h1>Cart</h1><div class="card">${items.map(p => `
      <div class="row"><span>${p.name} (₹${p.price})</span>
      <span><button onclick="changeQty(${p.id},-1)">−</button> ${cart[p.id]}
      <button onclick="changeQty(${p.id},1)">+</button></span></div>`).join('')}
      <h2>Total: ₹${total}</h2>
      <textarea id="address" placeholder="Delivery address"></textarea>
      <button onclick="placeOrder()">Place order (Cash on delivery)</button></div>`;
  },

  account: () => user
    ? `<div class="card"><h2>Hi, ${esc(user.name)}</h2><button onclick="setUser(null); render()">Log out</button></div>`
    : `<div class="card"><h2>Login or register</h2>
      <input id="name" placeholder="Name (only for register)">
      <input id="email" type="email" placeholder="Email">
      <input id="password" type="password" placeholder="Password (6+ characters)">
      <button onclick="signIn('login')">Login</button>
      <button onclick="signIn('register')">Register</button></div>`,

  orders: async () => {
    if (!user) return '<p><a href="#/account">Log in</a> to see your orders.</p>';
    const orders = await api('orders');
    return '<h1>My orders</h1>' + (orders.map(o => `<div class="card">
      <h3>Order #${o.id}: ₹${o.total}</h3><p>${o.items}</p><small>${o.created} UTC</small></div>`).join('') || '<p>No orders yet.</p>');
  }
};

async function signIn(type) {
  const val = id => document.getElementById(id).value;
  try {
    setUser(await api(type, { name: val('name'), email: val('email'), password: val('password') }));
    location.hash = '#/';
  } catch (e) { alert(e.message); }
}

async function placeOrder() {
  if (!user) { location.hash = '#/account'; return; }
  try {
    const items = Object.entries(cart).map(([id, qty]) => ({ id: Number(id), qty }));
    const r = await api('orders', { items, address: document.getElementById('address').value });
    cart = {}; saveCart();
    alert(`Order #${r.orderId} placed. Total ₹${r.total}`);
    location.hash = '#/orders';
  } catch (e) { alert(e.message); }
}

async function render() {
  const [, page, id] = location.hash.split('/');
  try { app.innerHTML = await (views[page] || views.home)(id); }
  catch (e) { app.innerHTML = `<p>${esc(e.message)}</p>`; }
}

window.addEventListener('hashchange', render);
(async () => {
  products = await api('products');
  saveCart(); setUser(user); render();
})();
