// FarmStand DB — IndexedDB wrapper for full offline persistence
const DB_NAME = 'farmstand';
const DB_VERSION = 1;

let db;

function openDB() {
  return new Promise((resolve, reject) => {
    if (db) return resolve(db);
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = e => {
      const d = e.target.result;
      if (!d.objectStoreNames.contains('products')) {
        const ps = d.createObjectStore('products', { keyPath: 'id', autoIncrement: true });
        ps.createIndex('name', 'name');
      }
      if (!d.objectStoreNames.contains('transactions')) {
        const ts = d.createObjectStore('transactions', { keyPath: 'id', autoIncrement: true });
        ts.createIndex('date', 'date');
      }
      if (!d.objectStoreNames.contains('customers')) {
        d.createObjectStore('customers', { keyPath: 'id', autoIncrement: true });
      }
      if (!d.objectStoreNames.contains('settings')) {
        d.createObjectStore('settings', { keyPath: 'key' });
      }
    };
    req.onsuccess = e => { db = e.target.result; resolve(db); };
    req.onerror = e => reject(e.target.error);
  });
}

function tx(store, mode = 'readonly') {
  return db.transaction(store, mode).objectStore(store);
}

function getAll(store) {
  return new Promise((res, rej) => {
    const req = tx(store).getAll();
    req.onsuccess = e => res(e.target.result);
    req.onerror = e => rej(e.target.error);
  });
}

function put(store, obj) {
  return new Promise((res, rej) => {
    const req = tx(store, 'readwrite').put(obj);
    req.onsuccess = e => res(e.target.result);
    req.onerror = e => rej(e.target.error);
  });
}

function del(store, key) {
  return new Promise((res, rej) => {
    const req = tx(store, 'readwrite').delete(key);
    req.onsuccess = e => res(e.target.result);
    req.onerror = e => rej(e.target.error);
  });
}

function getSetting(key, fallback = null) {
  return new Promise((res) => {
    const req = tx('settings').get(key);
    req.onsuccess = e => res(e.target.result ? e.target.result.value : fallback);
    req.onerror = () => res(fallback);
  });
}

function setSetting(key, value) {
  return put('settings', { key, value });
}

const DEFAULT_PRODUCTS = [
  { name: 'Heirloom tomatoes', emoji: '🍅', price: 4.50, stock: 32, maxStock: 40, unit: 'lb', category: 'Vegetables' },
  { name: 'Fresh basil', emoji: '🌿', price: 2.00, stock: 8, maxStock: 20, unit: 'bunch', category: 'Herbs' },
  { name: 'Zucchini', emoji: '🥒', price: 3.00, stock: 18, maxStock: 25, unit: 'lb', category: 'Vegetables' },
  { name: 'Corn', emoji: '🌽', price: 1.50, stock: 50, maxStock: 60, unit: 'ear', category: 'Vegetables' },
  { name: 'Strawberries', emoji: '🍓', price: 6.00, stock: 4, maxStock: 24, unit: 'pint', category: 'Fruit' },
  { name: 'Raw honey', emoji: '🍯', price: 12.00, stock: 15, maxStock: 20, unit: 'jar', category: 'Pantry' },
  { name: 'Farm eggs', emoji: '🥚', price: 5.00, stock: 24, maxStock: 36, unit: 'dozen', category: 'Dairy & Eggs' },
  { name: 'Sunflowers', emoji: '🌻', price: 3.50, stock: 3, maxStock: 20, unit: 'bunch', category: 'Flowers' },
];

const DEFAULT_CUSTOMERS = [
  { name: 'Maria S.', initials: 'MS', phone: '', visits: 12, totalSpent: 187.50, stamps: 8, maxStamps: 10, notes: 'Loves tomatoes' },
  { name: 'Tom K.', initials: 'TK', phone: '', visits: 7, totalSpent: 94.00, stamps: 5, maxStamps: 10, notes: '' },
  { name: 'Priya N.', initials: 'PN', phone: '', visits: 9, totalSpent: 143.00, stamps: 9, maxStamps: 10, notes: 'Allergic to nuts' },
  { name: 'James L.', initials: 'JL', phone: '', visits: 4, totalSpent: 52.00, stamps: 3, maxStamps: 10, notes: '' },
  { name: 'Claire B.', initials: 'CB', phone: '', visits: 6, totalSpent: 76.00, stamps: 6, maxStamps: 10, notes: 'Saturday regular' },
];

async function seedIfEmpty() {
  const seeded = await getSetting('seeded');
  if (seeded) return;
  for (const p of DEFAULT_PRODUCTS) await put('products', p);
  for (const c of DEFAULT_CUSTOMERS) await put('customers', c);
  // Seed sample transaction history for analytics
  const now = Date.now();
  const day = 86400000;
  const sampleTxns = [
    { date: now - 6*day, items: [{name:'Heirloom tomatoes',qty:3,price:4.5},{name:'Farm eggs',qty:1,price:5}], total: 18.50, customerId: null },
    { date: now - 5*day, items: [{name:'Raw honey',qty:2,price:12}], total: 24.00, customerId: null },
    { date: now - 4*day, items: [{name:'Corn',qty:6,price:1.5},{name:'Zucchini',qty:2,price:3}], total: 15.00, customerId: null },
    { date: now - 4*day, items: [{name:'Strawberries',qty:2,price:6},{name:'Fresh basil',qty:1,price:2}], total: 14.00, customerId: null },
    { date: now - 3*day, items: [{name:'Farm eggs',qty:2,price:5},{name:'Raw honey',qty:1,price:12}], total: 22.00, customerId: null },
    { date: now - 3*day, items: [{name:'Heirloom tomatoes',qty:4,price:4.5}], total: 18.00, customerId: null },
    { date: now - 2*day, items: [{name:'Sunflowers',qty:3,price:3.5},{name:'Fresh basil',qty:2,price:2}], total: 14.50, customerId: null },
    { date: now - 2*day, items: [{name:'Corn',qty:4,price:1.5},{name:'Strawberries',qty:1,price:6}], total: 12.00, customerId: null },
    { date: now - 1*day, items: [{name:'Raw honey',qty:1,price:12},{name:'Farm eggs',qty:1,price:5}], total: 17.00, customerId: null },
    { date: now - 1*day, items: [{name:'Heirloom tomatoes',qty:2,price:4.5},{name:'Zucchini',qty:1,price:3}], total: 12.00, customerId: null },
    { date: now - 1*day, items: [{name:'Strawberries',qty:3,price:6}], total: 18.00, customerId: null },
  ];
  for (const t of sampleTxns) await put('transactions', t);
  await setSetting('seeded', true);
}

window.FarmDB = { openDB, getAll, put, del, getSetting, setSetting, seedIfEmpty };
