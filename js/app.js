// FarmStand — Main App Logic
'use strict';

const $ = id => document.getElementById(id);
const fmt = n => '$' + Number(n).toFixed(2);
const initials = name => name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0,2);

// ── State ──────────────────────────────────────────────────────
let products = [];
let customers = [];
let transactions = [];
let cart = {};  // { productId: qty }
let activeTab = 'pos';
let editingProduct = null;
let editingCustomer = null;

// ── Boot ───────────────────────────────────────────────────────
async function boot() {
  await FarmDB.openDB();
  await FarmDB.seedIfEmpty();
  await loadAll();
  renderHeader();
  switchTab('pos');
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}

async function loadAll() {
  [products, customers, transactions] = await Promise.all([
    FarmDB.getAll('products'),
    FarmDB.getAll('customers'),
    FarmDB.getAll('transactions'),
  ]);
}

// ── Header ─────────────────────────────────────────────────────
function renderHeader() {
  const d = new Date();
  const days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  $('header-date').textContent = days[d.getDay()] + ' ' + months[d.getMonth()] + ' ' + d.getDate();
  const farm = localStorage.getItem('farmName') || 'My Farm';
  $('farm-name').textContent = farm;
}

// ── Navigation ─────────────────────────────────────────────────
function switchTab(tab) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  $('screen-' + tab).classList.add('active');
  $('nav-' + tab).classList.add('active');
  activeTab = tab;
  if (tab === 'pos') renderPOS();
  if (tab === 'inv') renderInv();
  if (tab === 'cust') renderCustomers();
  if (tab === 'analytics') renderAnalytics();
}

// ── Toast ──────────────────────────────────────────────────────
function showToast(msg, type = 'success') {
  const t = $('toast');
  t.textContent = msg;
  t.className = 'toast show ' + type;
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove('show'), 2400);
}

// ── Modal helpers ──────────────────────────────────────────────
function openModal(id) { $(id).classList.add('open'); }
function closeModal(id) { $(id).classList.remove('open'); }

// ═══════════════════════════════════════════════════════════════
// POS SCREEN
// ═══════════════════════════════════════════════════════════════
function renderPOS() {
  const grid = $('pos-grid');
  grid.innerHTML = products.map(p => {
    const low = p.stock <= 3;
    const out = p.stock === 0;
    return `<button class="pos-item ${out ? 'out' : ''}" onclick="addToCart(${p.id})" ${out ? 'disabled' : ''}>
      <span class="pos-emoji">${p.emoji}</span>
      <span class="pos-name">${p.name}</span>
      <span class="pos-price">${fmt(p.price)}<span class="pos-unit"> /${p.unit}</span></span>
      <span class="pos-stock ${low && !out ? 'low' : out ? 'out-label' : ''}">${out ? 'Out of stock' : low ? '⚠ ' + p.stock + ' left' : p.stock + ' left'}</span>
    </button>`;
  }).join('');
  renderCart();
}

function addToCart(id) {
  const p = products.find(x => x.id === id);
  if (!p || p.stock === 0) return;
  const currentInCart = cart[id] || 0;
  if (currentInCart >= p.stock) { showToast('No more stock available', 'warn'); return; }
  cart[id] = currentInCart + 1;
  renderCart();
  // Animate button
  const btn = $('pos-grid').querySelector(`[onclick="addToCart(${id})"]`);
  if (btn) { btn.classList.add('added'); setTimeout(() => btn.classList.remove('added'), 300); }
}

function changeQty(id, delta) {
  id = parseInt(id);
  const p = products.find(x => x.id === id);
  if (!p) return;
  cart[id] = Math.max(0, Math.min((cart[id] || 0) + delta, p.stock));
  if (cart[id] === 0) delete cart[id];
  renderCart();
}

function clearCart() {
  cart = {};
  renderCart();
}

function renderCart() {
  const keys = Object.keys(cart).map(Number);
  const ci = $('cart-items');
  const totRow = $('cart-total-row');
  const btn = $('checkout-btn');

  if (keys.length === 0) {
    ci.innerHTML = '<p class="cart-empty"><i class="ti ti-shopping-cart-off"></i> Tap a product to add it</p>';
    totRow.style.display = 'none';
    btn.disabled = true;
    btn.textContent = 'Charge';
    return;
  }

  let total = 0;
  ci.innerHTML = keys.map(id => {
    const p = products.find(x => x.id === id);
    const qty = cart[id];
    const line = p.price * qty;
    total += line;
    return `<div class="cart-item">
      <span class="cart-item-left">
        <span class="cart-emoji">${p.emoji}</span>
        <span class="cart-item-name">${p.name}</span>
      </span>
      <span class="cart-item-right">
        <button class="qty-btn" onclick="changeQty(${id},-1)">−</button>
        <span class="cart-qty">${qty}</span>
        <button class="qty-btn" onclick="changeQty(${id},1)">+</button>
        <span class="cart-line">${fmt(line)}</span>
      </span>
    </div>`;
  }).join('');

  totRow.style.display = 'flex';
  $('cart-total-val').textContent = fmt(total);
  btn.disabled = false;
  btn.innerHTML = `<i class="ti ti-cash"></i> Charge ${fmt(total)}`;
}

async function doCheckout() {
  const keys = Object.keys(cart).map(Number);
  if (keys.length === 0) return;

  const items = keys.map(id => {
    const p = products.find(x => x.id === id);
    return { name: p.name, emoji: p.emoji, qty: cart[id], price: p.price, productId: id };
  });
  const total = items.reduce((s, i) => s + i.qty * i.price, 0);

  // Deduct stock
  for (const item of items) {
    const p = products.find(x => x.id === item.productId);
    p.stock = Math.max(0, p.stock - item.qty);
    await FarmDB.put('products', p);
  }

  // Save transaction
  const txn = {
    date: Date.now(),
    items,
    total,
    customerId: null,
  };
  const newId = await FarmDB.put('transactions', txn);
  txn.id = newId;
  transactions.push(txn);

  // Show receipt modal
  $('receipt-amount').textContent = fmt(total);
  $('receipt-txn').textContent = '#' + String(newId).padStart(4,'0');
  $('receipt-time').textContent = new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
  $('receipt-items').innerHTML = items.map(i =>
    `<div class="receipt-row"><span>${i.emoji} ${i.name} ×${i.qty}</span><span>${fmt(i.qty * i.price)}</span></div>`
  ).join('');
  openModal('modal-receipt');

  cart = {};
  renderCart();
  renderPOS();
}

function closeReceipt() {
  closeModal('modal-receipt');
}

// ═══════════════════════════════════════════════════════════════
// INVENTORY SCREEN
// ═══════════════════════════════════════════════════════════════
function renderInv() {
  const low = products.filter(p => p.stock / (p.maxStock || 1) < 0.25).length;
  $('inv-count').textContent = products.length;
  $('inv-low').textContent = low;

  const search = ($('inv-search') || {}).value?.toLowerCase() || '';
  const cat = ($('inv-cat') || {}).value || 'all';
  let list = products.filter(p => {
    const matchSearch = !search || p.name.toLowerCase().includes(search);
    const matchCat = cat === 'all' || p.category === cat;
    return matchSearch && matchCat;
  });

  // Populate category filter
  const cats = [...new Set(products.map(p => p.category).filter(Boolean))].sort();
  const catSel = $('inv-cat');
  if (catSel && catSel.dataset.built !== '1') {
    cats.forEach(c => {
      const o = document.createElement('option');
      o.value = c; o.textContent = c;
      catSel.appendChild(o);
    });
    catSel.dataset.built = '1';
  }

  $('inv-list').innerHTML = list.length === 0 ? '<p class="empty-state">No products found</p>' :
    list.map(p => {
      const pct = Math.round((p.stock / (p.maxStock || p.stock || 1)) * 100);
      const barColor = pct < 25 ? 'var(--coral)' : pct < 60 ? 'var(--amber)' : 'var(--green-light)';
      const badge = pct < 25 ? `<span class="badge badge-red">${p.stock === 0 ? 'out' : 'low'}</span>` :
                    pct < 60 ? `<span class="badge badge-amber">medium</span>` :
                    `<span class="badge badge-green">good</span>`;
      return `<div class="inv-row" onclick="editProduct(${p.id})">
        <span class="inv-emoji">${p.emoji}</span>
        <div class="inv-info">
          <div class="inv-name-row">${p.name} ${badge}</div>
          <div class="inv-meta">${fmt(p.price)} / ${p.unit} · ${p.category || 'Uncategorized'}</div>
          <div class="stock-bar"><div class="stock-fill" style="width:${Math.min(pct,100)}%;background:${barColor}"></div></div>
        </div>
        <div class="inv-right">
          <div class="inv-qty">${p.stock}</div>
          <div class="inv-qty-label">in stock</div>
        </div>
      </div>`;
    }).join('');
}

function openAddProduct() {
  editingProduct = null;
  $('product-modal-title').textContent = 'Add product';
  $('prod-name').value = '';
  $('prod-emoji').value = '🌱';
  $('prod-price').value = '';
  $('prod-stock').value = '';
  $('prod-maxstock').value = '';
  $('prod-unit').value = 'lb';
  $('prod-category').value = 'Vegetables';
  $('prod-delete-btn').style.display = 'none';
  openModal('modal-product');
}

function editProduct(id) {
  const p = products.find(x => x.id === id);
  if (!p) return;
  editingProduct = p;
  $('product-modal-title').textContent = 'Edit product';
  $('prod-name').value = p.name;
  $('prod-emoji').value = p.emoji;
  $('prod-price').value = p.price;
  $('prod-stock').value = p.stock;
  $('prod-maxstock').value = p.maxStock || '';
  $('prod-unit').value = p.unit;
  $('prod-category').value = p.category || 'Vegetables';
  $('prod-delete-btn').style.display = 'block';
  openModal('modal-product');
}

async function saveProduct() {
  const name = $('prod-name').value.trim();
  const price = parseFloat($('prod-price').value);
  const stock = parseInt($('prod-stock').value);
  if (!name || isNaN(price) || isNaN(stock)) { showToast('Please fill all required fields', 'warn'); return; }

  const obj = {
    name,
    emoji: $('prod-emoji').value || '🌱',
    price,
    stock,
    maxStock: parseInt($('prod-maxstock').value) || stock,
    unit: $('prod-unit').value || 'unit',
    category: $('prod-category').value || 'Other',
  };
  if (editingProduct) obj.id = editingProduct.id;

  const id = await FarmDB.put('products', obj);
  obj.id = id;

  if (editingProduct) {
    const idx = products.findIndex(x => x.id === editingProduct.id);
    products[idx] = obj;
  } else {
    products.push(obj);
  }

  closeModal('modal-product');
  renderInv();
  showToast(editingProduct ? 'Product updated' : 'Product added');
}

async function deleteProduct() {
  if (!editingProduct) return;
  if (!confirm(`Delete "${editingProduct.name}"? This cannot be undone.`)) return;
  await FarmDB.del('products', editingProduct.id);
  products = products.filter(x => x.id !== editingProduct.id);
  delete cart[editingProduct.id];
  closeModal('modal-product');
  renderInv();
  showToast('Product deleted');
}

// ═══════════════════════════════════════════════════════════════
// CUSTOMERS SCREEN
// ═══════════════════════════════════════════════════════════════
function renderCustomers() {
  const totalStamps = customers.reduce((s, c) => s + c.stamps, 0);
  const rewards = customers.filter(c => c.stamps >= c.maxStamps).length;
  $('cust-count').textContent = customers.length;
  $('cust-rewards').textContent = rewards;

  const search = ($('cust-search') || {}).value?.toLowerCase() || '';
  const list = customers.filter(c => !search || c.name.toLowerCase().includes(search));

  $('cust-list').innerHTML = list.length === 0 ? '<p class="empty-state">No customers yet</p>' :
    list.map(c => {
      const pct = Math.round((c.stamps / c.maxStamps) * 100);
      const ready = c.stamps >= c.maxStamps;
      const stamps = Array.from({length: c.maxStamps}, (_, i) =>
        `<div class="stamp ${i < c.stamps ? 'filled' : ''}"></div>`
      ).join('');
      return `<div class="cust-row" onclick="editCustomer(${c.id})">
        <div class="cust-avatar" style="background:${avatarBg(c.name)};color:${avatarFg(c.name)}">${c.initials || initials(c.name)}</div>
        <div class="cust-info">
          <div class="cust-name-row">${c.name} ${ready ? '<span class="badge badge-green">reward ready!</span>' : ''}</div>
          <div class="cust-meta">${c.visits} visit${c.visits !== 1 ? 's' : ''} · ${fmt(c.totalSpent)} spent</div>
          <div class="stamp-row">${stamps}</div>
        </div>
        <div class="cust-stamps">
          <div class="cust-stamps-val ${ready ? 'ready' : ''}">${c.stamps}/${c.maxStamps}</div>
          <div class="cust-stamps-lbl">stamps</div>
        </div>
      </div>`;
    }).join('');
}

const AVATAR_COLORS = [
  ['#E1F5EE','#085041'], ['#FAEEDA','#633806'], ['#E6F1FB','#0C447C'],
  ['#FBEAF0','#72243E'], ['#EAF3DE','#27500A'], ['#EEEDFE','#3C3489'],
];
function avatarBg(name) { return AVATAR_COLORS[name.charCodeAt(0) % AVATAR_COLORS.length][0]; }
function avatarFg(name) { return AVATAR_COLORS[name.charCodeAt(0) % AVATAR_COLORS.length][1]; }

function openAddCustomer() {
  editingCustomer = null;
  $('cust-modal-title').textContent = 'Add customer';
  $('cust-name-inp').value = '';
  $('cust-phone').value = '';
  $('cust-notes').value = '';
  $('cust-stamps-inp').value = '0';
  $('cust-delete-btn').style.display = 'none';
  openModal('modal-customer');
}

function editCustomer(id) {
  const c = customers.find(x => x.id === id);
  if (!c) return;
  editingCustomer = c;
  $('cust-modal-title').textContent = 'Edit customer';
  $('cust-name-inp').value = c.name;
  $('cust-phone').value = c.phone || '';
  $('cust-notes').value = c.notes || '';
  $('cust-stamps-inp').value = c.stamps;
  $('cust-delete-btn').style.display = 'block';
  openModal('modal-customer');
}

async function saveCustomer() {
  const name = $('cust-name-inp').value.trim();
  if (!name) { showToast('Name is required', 'warn'); return; }
  const stamps = Math.max(0, parseInt($('cust-stamps-inp').value) || 0);

  const obj = {
    name,
    initials: initials(name),
    phone: $('cust-phone').value.trim(),
    notes: $('cust-notes').value.trim(),
    stamps,
    maxStamps: 10,
    visits: editingCustomer ? editingCustomer.visits : 0,
    totalSpent: editingCustomer ? editingCustomer.totalSpent : 0,
  };
  if (editingCustomer) obj.id = editingCustomer.id;

  const id = await FarmDB.put('customers', obj);
  obj.id = id;

  if (editingCustomer) {
    const idx = customers.findIndex(x => x.id === editingCustomer.id);
    customers[idx] = obj;
  } else {
    customers.push(obj);
  }

  closeModal('modal-customer');
  renderCustomers();
  showToast(editingCustomer ? 'Customer updated' : 'Customer added');
}

async function deleteCustomer() {
  if (!editingCustomer) return;
  if (!confirm(`Remove "${editingCustomer.name}" from your list?`)) return;
  await FarmDB.del('customers', editingCustomer.id);
  customers = customers.filter(x => x.id !== editingCustomer.id);
  closeModal('modal-customer');
  renderCustomers();
  showToast('Customer removed');
}

async function addStamp(id) {
  const c = customers.find(x => x.id === id);
  if (!c) return;
  c.stamps = Math.min(c.stamps + 1, c.maxStamps);
  await FarmDB.put('customers', c);
  renderCustomers();
  showToast(c.stamps >= c.maxStamps ? '🎉 Reward earned!' : 'Stamp added!');
}

// ═══════════════════════════════════════════════════════════════
// ANALYTICS SCREEN
// ═══════════════════════════════════════════════════════════════
function renderAnalytics() {
  const now = Date.now();
  const day = 86400000;

  // Today
  const todayStart = new Date(); todayStart.setHours(0,0,0,0);
  const todayTxns = transactions.filter(t => t.date >= todayStart.getTime());
  const todaySales = todayTxns.reduce((s, t) => s + t.total, 0);

  // This week (last 7 days)
  const weekDays = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const weekSales = Array(7).fill(0);
  const today = new Date();
  const todayDow = (today.getDay() + 6) % 7; // Mon=0

  transactions.forEach(t => {
    const d = new Date(t.date);
    const diff = Math.floor((today - d) / day);
    if (diff < 7) {
      const dow = (d.getDay() + 6) % 7;
      weekSales[dow] += t.total;
    }
  });

  $('analytics-today').textContent = fmt(todaySales);
  $('analytics-txns').textContent = todayTxns.length;

  const weekTotal = weekSales.reduce((a,b) => a+b, 0);
  $('analytics-week').textContent = fmt(weekTotal);

  const avgSale = todayTxns.length > 0 ? todaySales / todayTxns.length : 0;
  $('analytics-avg').textContent = fmt(avgSale);

  // Weekly bar chart
  const maxBar = Math.max(...weekSales, 1);
  $('weekly-chart').innerHTML = weekDays.map((d, i) => {
    const pct = Math.round((weekSales[i] / maxBar) * 100);
    const isToday = i === todayDow;
    return `<div class="bar-row">
      <span class="bar-label ${isToday ? 'today' : ''}">${d}</span>
      <div class="bar-track">
        <div class="bar-fill ${isToday ? 'today' : ''}" style="width:${Math.max(pct,2)}%">
          ${weekSales[i] > 0 ? `<span class="bar-val">${fmt(weekSales[i])}</span>` : ''}
        </div>
      </div>
    </div>`;
  }).join('');

  // Top products
  const salesByProduct = {};
  transactions.forEach(t => {
    (t.items || []).forEach(item => {
      const key = item.name;
      if (!salesByProduct[key]) salesByProduct[key] = { name: item.name, emoji: item.emoji || '📦', qty: 0, rev: 0 };
      salesByProduct[key].qty += item.qty;
      salesByProduct[key].rev += item.qty * item.price;
    });
  });
  const top = Object.values(salesByProduct).sort((a,b) => b.rev - a.rev).slice(0, 5);

  $('top-products').innerHTML = top.length === 0 ? '<p class="empty-state">No sales data yet</p>' :
    top.map((t, i) => `
      <div class="top-row">
        <span class="top-rank">#${i+1}</span>
        <span class="top-emoji">${t.emoji}</span>
        <div class="top-info">
          <div class="top-name">${t.name}</div>
          <div class="top-sold">${t.qty} sold</div>
        </div>
        <span class="top-rev">${fmt(t.rev)}</span>
      </div>`).join('');

  // Recent transactions
  const recent = [...transactions].sort((a,b) => b.date - a.date).slice(0,5);
  $('recent-txns').innerHTML = recent.length === 0 ? '<p class="empty-state">No transactions yet</p>' :
    recent.map(t => {
      const d = new Date(t.date);
      const time = d.toLocaleDateString([], {month:'short',day:'numeric'}) + ' ' + d.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
      return `<div class="txn-row">
        <div class="txn-info">
          <div class="txn-items">${(t.items||[]).map(i => i.emoji || '📦').join('')} ${(t.items||[]).map(i=>i.name).join(', ')}</div>
          <div class="txn-time">${time}</div>
        </div>
        <div class="txn-total">${fmt(t.total)}</div>
      </div>`;
    }).join('');
}

// ═══════════════════════════════════════════════════════════════
// SETTINGS
// ═══════════════════════════════════════════════════════════════
function openSettings() {
  $('settings-farm-name').value = localStorage.getItem('farmName') || 'My Farm';
  openModal('modal-settings');
}

function saveSettings() {
  const name = $('settings-farm-name').value.trim() || 'My Farm';
  localStorage.setItem('farmName', name);
  $('farm-name').textContent = name;
  closeModal('modal-settings');
  showToast('Settings saved');
}

async function exportCSV() {
  const rows = [['Date','Items','Total']];
  transactions.sort((a,b)=>a.date-b.date).forEach(t => {
    rows.push([
      new Date(t.date).toLocaleDateString(),
      (t.items||[]).map(i => `${i.name} x${i.qty}`).join('; '),
      t.total.toFixed(2)
    ]);
  });
  const csv = rows.map(r => r.map(c => `"${c}"`).join(',')).join('\n');
  const blob = new Blob([csv], {type:'text/csv'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'farmstand-sales.csv';
  a.click();
  showToast('CSV exported!');
}

// expose globals
window.switchTab = switchTab;
window.addToCart = addToCart;
window.changeQty = changeQty;
window.clearCart = clearCart;
window.doCheckout = doCheckout;
window.closeReceipt = closeReceipt;
window.openAddProduct = openAddProduct;
window.editProduct = editProduct;
window.saveProduct = saveProduct;
window.deleteProduct = deleteProduct;
window.openAddCustomer = openAddCustomer;
window.editCustomer = editCustomer;
window.saveCustomer = saveCustomer;
window.deleteCustomer = deleteCustomer;
window.addStamp = addStamp;
window.closeModal = closeModal;
window.openSettings = openSettings;
window.saveSettings = saveSettings;
window.exportCSV = exportCSV;
window.renderInv = renderInv;
window.renderCustomers = renderCustomers;

document.addEventListener('DOMContentLoaded', boot);
