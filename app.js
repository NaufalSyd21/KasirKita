(() => {
  'use strict';

  const STORAGE_KEY = 'kasirkita_pos_state_v1';
  const LOW_STOCK_THRESHOLD = 5;

  const rupiahFmt = new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  });

  const numberFmt = new Intl.NumberFormat('id-ID');

  const dateTimeFmt = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  const shortDateFmt = new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: 'numeric'
  });

  const clockFmt = new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });

  // ==================== STATE ====================
  let state = loadState();
  let activeView = 'pos';
  let activeCategory = 'Semua';
  let reportPeriod = 'today';
  let currentReceiptTx = null;
  let confirmResolver = null;
  let activeCart = createEmptyCart();

  function createEmptyCart() {
    return {
      items: [], // { productId, qty, note }
      orderType: 'Dine-in',
      customer: '',
      discountType: 'percent',
      discountValue: 0
    };
  }

  function cloneSeed() {
    const seed = window.KASIRKITA_SEED;
    return {
      categories: [...seed.categories],
      settings: { ...seed.settings },
      products: seed.products.map((p) => ({ ...p })),
      transactions: seed.transactions.map((t) => ({
        ...t,
        items: t.items.map((i) => ({ ...i }))
      })),
      heldOrders: [],
      invoiceSeq: 111
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return cloneSeed();
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.products) || !Array.isArray(parsed.transactions)) {
        return cloneSeed();
      }
      return {
        ...cloneSeed(),
        ...parsed,
        settings: { ...window.KASIRKITA_SEED.settings, ...(parsed.settings || {}) },
        heldOrders: Array.isArray(parsed.heldOrders) ? parsed.heldOrders : []
      };
    } catch {
      return cloneSeed();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      toast('Gagal menyimpan ke penyimpanan lokal browser.', 'error');
    }
  }

  // ==================== HELPERS ====================
  function $(id) {
    return document.getElementById(id);
  }

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[ch]));
  }

  function formatRp(amount) {
    return rupiahFmt.format(Math.round(Number(amount) || 0)).replace(/\u00a0/g, ' ');
  }

  function formatCompactRp(amount) {
    const val = Math.round(Number(amount) || 0);
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(val % 1_000_000 === 0 ? 0 : 1)}jt`;
    if (val >= 1_000) return `${Math.round(val / 1_000)}rb`;
    return String(val);
  }

  function monogram(name) {
    const words = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return 'PR';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  }

  function parseDigits(str) {
    const cleaned = String(str || '').replace(/[^\d]/g, '');
    return cleaned ? parseInt(cleaned, 10) : 0;
  }

  function sameDay(isoA, dateB) {
    const a = new Date(isoA);
    return (
      a.getFullYear() === dateB.getFullYear() &&
      a.getMonth() === dateB.getMonth() &&
      a.getDate() === dateB.getDate()
    );
  }

  function getProduct(id) {
    return state.products.find((p) => p.id === id);
  }

  function toast(message, type = 'default') {
    const stack = $('toast-stack');
    const el = document.createElement('div');
    el.className = `toast${type === 'error' ? ' is-error' : type === 'success' ? ' is-success' : ''}`;
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 2800);
  }

  // ==================== DIALOG UTILITIES ====================
  function setupDialogs() {
    // Reset returnValue on close to avoid stale values leaking across modal invocations
    document.querySelectorAll('dialog').forEach((dialog) => {
      dialog.addEventListener('close', () => {
        if (dialog.id === 'confirm-dialog' && confirmResolver) {
          const ok = dialog.returnValue === 'confirm';
          const resolve = confirmResolver;
          confirmResolver = null;
          resolve(ok);
        }
        dialog.returnValue = '';
      });
    });

    // Fallback light-dismiss for browsers without <dialog closedby="any"> support
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e, dialog) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
        let pressedOutside = false;
        dialog.addEventListener('pointerdown', (e) => {
          pressedOutside = outside(e, dialog);
        });
        dialog.addEventListener('pointerup', (e) => {
          if (pressedOutside && outside(e, dialog)) dialog.close();
          pressedOutside = false;
        });
      });
    }

    document.addEventListener('click', (e) => {
      const closeBtn = e.target.closest('[data-close-dialog]');
      if (!closeBtn) return;
      const targetId = closeBtn.dataset.closeDialog;
      const dialog = $(targetId);
      if (dialog && dialog.open) dialog.close();
    });
  }

  function askConfirm({ title = 'Konfirmasi', message, okLabel = 'Lanjutkan', danger = true }) {
    const dialog = $('confirm-dialog');
    $('confirm-title').textContent = title;
    $('confirm-message').textContent = message;
    const okBtn = $('confirm-ok-btn');
    okBtn.textContent = okLabel;
    okBtn.className = danger ? 'btn-danger' : 'btn-primary';
    dialog.showModal();
    return new Promise((resolve) => {
      confirmResolver = resolve;
    });
  }

  // ==================== CART CALCULATIONS ====================
  function computeTotals(cart = activeCart) {
    let subtotal = 0;
    let totalCost = 0;
    let itemCount = 0;

    for (const line of cart.items) {
      const prod = getProduct(line.productId);
      if (!prod) continue;
      subtotal += prod.price * line.qty;
      totalCost += (prod.cost || 0) * line.qty;
      itemCount += line.qty;
    }

    const rawDisc = Number(cart.discountValue) || 0;
    const discountAmount = cart.discountType === 'percent'
      ? Math.round(subtotal * (Math.min(100, Math.max(0, rawDisc)) / 100))
      : Math.min(subtotal, Math.max(0, Math.round(rawDisc)));

    const taxable = Math.max(0, subtotal - discountAmount);
    const taxRate = state.settings.taxEnabled ? Math.max(0, Number(state.settings.taxRate) || 0) : 0;
    const taxAmount = Math.round(taxable * (taxRate / 100));
    const total = taxable + taxAmount;

    return { subtotal, totalCost, itemCount, discountAmount, taxRate, taxAmount, total };
  }

  // ==================== NAVIGATION & HEADER ====================
  function switchView(viewName) {
    activeView = viewName;
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      if (btn.dataset.view === viewName) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    });
    document.querySelectorAll('.view').forEach((sec) => {
      sec.hidden = sec.id !== `view-${viewName}`;
    });

    if (viewName === 'pos') renderPOS();
    if (viewName === 'history') renderHistory();
    if (viewName === 'products') renderProductsTable();
    if (viewName === 'reports') renderReports();
  }

  function updateHeaderBadges() {
    $('header-store-name').textContent = state.settings.storeName || 'KasirKita';
    $('header-store-subtitle').textContent = 'Point of Sale';

    const lowCount = state.products.filter((p) => p.stock <= LOW_STOCK_THRESHOLD).length;
    const lowBadge = $('low-stock-badge');
    lowBadge.hidden = lowCount === 0;
    lowBadge.textContent = String(lowCount);

    const heldCount = state.heldOrders.length;
    const heldBadge = $('held-orders-badge');
    heldBadge.hidden = heldCount === 0;
    heldBadge.textContent = String(heldCount);
  }

  // ==================== POS: CATALOG & CART ====================
  function renderCategoryBar() {
    const bar = $('category-bar');
    const cats = ['Semua', ...state.categories];
    bar.innerHTML = cats.map((cat) => {
      const count = cat === 'Semua'
        ? state.products.length
        : state.products.filter((p) => p.category === cat).length;
      const pressed = cat === activeCategory;
      return `
        <button type="button" class="cat-pill" data-category="${esc(cat)}" aria-pressed="${pressed}">
          <span>${esc(cat)}</span>
          <span class="cat-count">${count}</span>
        </button>
      `;
    }).join('');
  }

  function renderProductGrid() {
    const grid = $('product-grid');
    const query = $('pos-search').value.trim().toLowerCase();

    const filtered = state.products.filter((p) => {
      const matchCat = activeCategory === 'Semua' || p.category === activeCategory;
      const matchQuery = !query
        || p.name.toLowerCase().includes(query)
        || p.sku.toLowerCase().includes(query)
        || p.category.toLowerCase().includes(query);
      return matchCat && matchQuery;
    });

    if (filtered.length === 0) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <svg viewBox="0 0 24 24" width="38" height="38" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
            <circle cx="11" cy="11" r="7"/>
            <path d="m20 20-3.5-3.5"/>
          </svg>
          <strong>Produk tidak ditemukan</strong>
          <p>Coba kata kunci lain atau ubah filter kategori.</p>
        </div>
      `;
      return;
    }

    grid.innerHTML = filtered.map((p) => {
      const cartLine = activeCart.items.find((i) => i.productId === p.id);
      const inCartQty = cartLine ? cartLine.qty : 0;
      const outOfStock = p.stock <= 0;
      const lowStock = !outOfStock && p.stock <= LOW_STOCK_THRESHOLD;
      const stockClass = outOfStock ? 'empty' : lowStock ? 'low' : '';
      const stockText = outOfStock ? 'Habis' : `Stok ${p.stock}`;
      const swatch = `swatch-${esc(p.color || 'teal')}`;

      return `
        <button type="button" class="product-card${inCartQty > 0 ? ' in-cart' : ''}" data-add-id="${esc(p.id)}" ${outOfStock ? 'disabled' : ''}>
          <div class="product-card-top">
            <span class="product-monogram ${swatch}" aria-hidden="true">${esc(monogram(p.name))}</span>
            <span class="stock-chip ${stockClass}">${esc(stockText)}</span>
          </div>
          <span class="product-card-name">${esc(p.name)}</span>
          <span class="product-card-sku">${esc(p.sku)}</span>
          <div class="product-card-bottom">
            <span class="product-price">${esc(formatRp(p.price))}</span>
            ${inCartQty > 0
              ? `<span class="product-cart-qty" aria-label="${inCartQty} di keranjang">${inCartQty}</span>`
              : `<span class="product-add-dot" aria-hidden="true">+</span>`}
          </div>
        </button>
      `;
    }).join('');
  }

  function renderCart() {
    const itemsEl = $('cart-items');
    const totals = computeTotals(activeCart);

    $('cart-item-count').textContent = `${totals.itemCount} item`;
    $('mobile-cart-count').textContent = `${totals.itemCount} item`;
    $('mobile-cart-total').textContent = formatRp(totals.total);

    document.querySelectorAll('input[name="orderType"]').forEach((r) => {
      r.checked = r.value === activeCart.orderType;
    });
    if (document.activeElement !== $('customer-name')) {
      $('customer-name').value = activeCart.customer;
    }
    if (document.activeElement !== $('discount-value')) {
      $('discount-value').value = activeCart.discountValue > 0 ? String(activeCart.discountValue) : '';
    }
    document.querySelectorAll('.disc-btn').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.discType === activeCart.discountType));
    });

    if (activeCart.items.length === 0) {
      itemsEl.innerHTML = `
        <div class="empty-state">
          <svg viewBox="0 0 24 24" width="42" height="42" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="9" cy="20" r="1.5"/>
            <circle cx="18" cy="20" r="1.5"/>
            <path d="M2 3h3l2.4 11.2a2 2 0 0 0 2 1.6h8.7a2 2 0 0 0 2-1.6L22 7H6"/>
          </svg>
          <strong>Keranjang masih kosong</strong>
          <p>Pilih menu di sebelah kiri untuk mulai membuat pesanan.</p>
        </div>
      `;
    } else {
      itemsEl.innerHTML = activeCart.items.map((line) => {
        const prod = getProduct(line.productId);
        if (!prod) return '';
        const lineTotal = prod.price * line.qty;
        return `
          <div class="cart-item" data-cart-id="${esc(prod.id)}">
            <div class="cart-item-info">
              <div class="cart-item-name">${esc(prod.name)}</div>
              <div class="cart-item-unit">${esc(formatRp(prod.price))} × ${line.qty}</div>
            </div>
            <div class="cart-item-total">${esc(formatRp(lineTotal))}</div>
            <div class="cart-item-controls">
              <div class="qty-stepper">
                <button type="button" class="qty-btn" data-qty-action="dec" data-id="${esc(prod.id)}" aria-label="Kurangi ${esc(prod.name)}">−</button>
                <span class="qty-val">${line.qty}</span>
                <button type="button" class="qty-btn" data-qty-action="inc" data-id="${esc(prod.id)}" aria-label="Tambah ${esc(prod.name)}">+</button>
              </div>
              <input type="text" class="cart-note-input" data-note-id="${esc(prod.id)}" value="${esc(line.note || '')}" placeholder="Catatan…" maxlength="40" aria-label="Catatan untuk ${esc(prod.name)}">
              <button type="button" class="cart-remove-btn" data-remove-id="${esc(prod.id)}" aria-label="Hapus ${esc(prod.name)}">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3 6h18"/>
                  <path d="M8 6V4h8v2"/>
                  <path d="M19 6l-1 14H6L5 6"/>
                </svg>
              </button>
            </div>
          </div>
        `;
      }).join('');
    }

    $('summary-subtotal').textContent = formatRp(totals.subtotal);
    const discRow = $('summary-discount-row');
    discRow.hidden = totals.discountAmount <= 0;
    $('summary-discount').textContent = `-${formatRp(totals.discountAmount)}`;

    const taxRow = $('summary-tax-row');
    taxRow.hidden = !state.settings.taxEnabled || totals.taxRate <= 0;
    $('summary-tax-label').textContent = `PPN (${totals.taxRate}%)`;
    $('summary-tax').textContent = formatRp(totals.taxAmount);
    $('summary-total').textContent = formatRp(totals.total);

    const payBtn = $('btn-open-payment');
    payBtn.disabled = activeCart.items.length === 0;
    payBtn.textContent = `Bayar ${formatRp(totals.total)}`;
  }

  function renderPOS() {
    renderCategoryBar();
    renderProductGrid();
    renderCart();
  }

  function addToCart(productId) {
    const prod = getProduct(productId);
    if (!prod || prod.stock <= 0) {
      toast('Stok produk habis.', 'error');
      return;
    }
    const existing = activeCart.items.find((i) => i.productId === productId);
    if (existing) {
      if (existing.qty >= prod.stock) {
        toast(`Stok ${prod.name} tersisa ${prod.stock}.`, 'error');
        return;
      }
      existing.qty += 1;
    } else {
      activeCart.items.push({ productId, qty: 1, note: '' });
    }
    renderProductGrid();
    renderCart();
  }

  function updateCartQty(productId, delta) {
    const idx = activeCart.items.findIndex((i) => i.productId === productId);
    if (idx === -1) return;
    const prod = getProduct(productId);
    const next = activeCart.items[idx].qty + delta;
    if (next <= 0) {
      activeCart.items.splice(idx, 1);
    } else if (prod && next > prod.stock) {
      toast(`Stok ${prod.name} maksimal ${prod.stock}.`, 'error');
      return;
    } else {
      activeCart.items[idx].qty = next;
    }
    renderProductGrid();
    renderCart();
  }

  function removeFromCart(productId) {
    activeCart.items = activeCart.items.filter((i) => i.productId !== productId);
    renderProductGrid();
    renderCart();
  }

  function toggleMobileCart(open) {
    const panel = $('cart-panel');
    const backdrop = $('cart-backdrop');
    panel.classList.toggle('is-open', open);
    backdrop.hidden = !open;
  }

  // ==================== HOLD / RESUME ORDERS ====================
  function holdCurrentOrder() {
    if (activeCart.items.length === 0) {
      toast('Keranjang kosong, tidak ada yang bisa ditahan.', 'error');
      return;
    }
    const totals = computeTotals(activeCart);
    state.heldOrders.unshift({
      id: `hold-${Date.now()}`,
      savedAt: new Date().toISOString(),
      label: activeCart.customer.trim() || `${activeCart.orderType} #${state.heldOrders.length + 1}`,
      total: totals.total,
      itemCount: totals.itemCount,
      cart: JSON.parse(JSON.stringify(activeCart))
    });
    saveState();
    activeCart = createEmptyCart();
    renderPOS();
    updateHeaderBadges();
    toggleMobileCart(false);
    toast('Pesanan berhasil ditahan.', 'success');
  }

  function openHeldOrdersDialog() {
    const list = $('held-orders-list');
    if (state.heldOrders.length === 0) {
      list.innerHTML = `
        <div class="empty-state">
          <strong>Belum ada pesanan ditahan</strong>
          <p>Gunakan tombol "Tahan" di keranjang untuk menyimpan sementara pesanan pelanggan.</p>
        </div>
      `;
    } else {
      list.innerHTML = state.heldOrders.map((h) => `
        <div class="held-card">
          <div>
            <strong>${esc(h.label)}</strong>
            <span>${h.itemCount} item · ${esc(formatRp(h.total))} · ${esc(dateTimeFmt.format(new Date(h.savedAt)))}</span>
          </div>
          <div class="held-actions">
            <button type="button" class="btn-primary btn-sm" data-resume-hold="${esc(h.id)}">Muat</button>
            <button type="button" class="btn-danger-outline btn-sm" data-delete-hold="${esc(h.id)}">Hapus</button>
          </div>
        </div>
      `).join('');
    }
    $('held-dialog').showModal();
  }

  // ==================== PAYMENT & RECEIPT ====================
  function buildQuickCashOptions(total) {
    const set = new Set([total]);
    [10000, 20000, 50000, 100000].forEach((step) => {
      const rounded = Math.ceil(total / step) * step;
      if (rounded > total) set.add(rounded);
    });
    [50000, 100000, 200000].forEach((bill) => {
      if (bill >= total) set.add(bill);
    });
    return Array.from(set).sort((a, b) => a - b).slice(0, 4);
  }

  function generateMockQrisSvg(seedText) {
    const size = 15;
    const cell = 10;
    let hash = 0;
    for (let i = 0; i < seedText.length; i++) {
      hash = ((hash << 5) - hash + seedText.charCodeAt(i)) | 0;
    }
    const isFinder = (r, c) =>
      (r < 5 && c < 5) || (r < 5 && c >= size - 5) || (r >= size - 5 && c < 5);

    let rects = '';
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        let on = false;
        if (isFinder(r, c)) {
          const lr = r >= size - 5 ? r - (size - 5) : r;
          const lc = c >= size - 5 ? c - (size - 5) : c;
          on = lr === 0 || lr === 4 || lc === 0 || lc === 4 || (lr === 2 && lc === 2);
        } else {
          const bit = ((hash >>> ((r * 3 + c * 7) % 24)) ^ (r * 13 + c * 17)) & 1;
          on = bit === 1;
        }
        if (on) {
          rects += `<rect x="${c * cell}" y="${r * cell}" width="${cell}" height="${cell}" rx="1.5"/>`;
        }
      }
    }
    return `<svg viewBox="0 0 ${size * cell} ${size * cell}" width="160" height="160" fill="#1c1917" role="img" aria-label="Ilustrasi QRIS">${rects}</svg>`;
  }

  function openPaymentDialog() {
    if (activeCart.items.length === 0) return;
    const totals = computeTotals(activeCart);

    $('pay-due-amount').textContent = formatRp(totals.total);
    $('cash-received').value = numberFmt.format(totals.total);
    $('cash-error').textContent = '';
    $('payment-ref').value = '';

    document.querySelector('input[name="paymentMethod"][value="Tunai"]').checked = true;
    const quickOptions = buildQuickCashOptions(totals.total);
    $('quick-cash-grid').innerHTML = quickOptions.map((amt, idx) => `
      <button type="button" class="quick-cash-btn" data-cash-val="${amt}">
        ${idx === 0 ? `Uang Pas (${esc(formatRp(amt))})` : esc(formatRp(amt))}
      </button>
    `).join('');

    $('qris-svg-container').innerHTML = generateMockQrisSvg(`${Date.now()}-${totals.total}`);
    syncPaymentMethodUI();
    updateChangeDisplay();
    toggleMobileCart(false);
    $('payment-dialog').showModal();
  }

  function getSelectedPaymentMethod() {
    const checked = document.querySelector('input[name="paymentMethod"]:checked');
    return checked ? checked.value : 'Tunai';
  }

  function syncPaymentMethodUI() {
    const method = getSelectedPaymentMethod();
    $('pay-cash-section').hidden = method !== 'Tunai';
    $('pay-qris-section').hidden = method !== 'QRIS';
    $('pay-ref-section').hidden = method !== 'Debit' && method !== 'Transfer';
    $('cash-error').textContent = '';
  }

  function updateChangeDisplay() {
    const totals = computeTotals(activeCart);
    const paid = parseDigits($('cash-received').value);
    const diff = paid - totals.total;
    const wrap = $('change-display');
    wrap.classList.remove('is-short', 'is-ok');
    if (paid === 0) {
      $('pay-change-amount').textContent = formatRp(0);
    } else if (diff < 0) {
      wrap.classList.add('is-short');
      $('pay-change-amount').textContent = `Kurang ${formatRp(Math.abs(diff))}`;
    } else {
      wrap.classList.add('is-ok');
      $('pay-change-amount').textContent = formatRp(diff);
    }
  }

  function completePayment(e) {
    e.preventDefault();
    const totals = computeTotals(activeCart);
    if (totals.itemCount === 0) return;

    const method = getSelectedPaymentMethod();
    let paid = totals.total;
    let change = 0;

    if (method === 'Tunai') {
      paid = parseDigits($('cash-received').value);
      if (paid < totals.total) {
        $('cash-error').textContent = `Uang diterima kurang ${formatRp(totals.total - paid)}.`;
        $('cash-received').focus();
        return;
      }
      change = paid - totals.total;
    }

    // Re-check stock before finalizing
    for (const line of activeCart.items) {
      const prod = getProduct(line.productId);
      if (!prod || prod.stock < line.qty) {
        toast(`Stok ${prod ? prod.name : 'produk'} tidak mencukupi.`, 'error');
        return;
      }
    }

    const now = new Date();
    const invoiceNo = `INV-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(state.invoiceSeq).padStart(3, '0')}`;
    state.invoiceSeq += 1;

    const txItems = activeCart.items.map((line) => {
      const prod = getProduct(line.productId);
      prod.stock -= line.qty;
      return {
        productId: prod.id,
        sku: prod.sku,
        name: prod.name,
        price: prod.price,
        cost: prod.cost || 0,
        qty: line.qty,
        note: (line.note || '').trim()
      };
    });

    const tx = {
      id: `tx-${Date.now()}`,
      invoiceNo,
      createdAt: now.toISOString(),
      orderType: activeCart.orderType,
      customer: activeCart.customer.trim() || 'Umum',
      paymentMethod: method,
      paymentRef: $('payment-ref').value.trim(),
      items: txItems,
      subtotal: totals.subtotal,
      totalCost: totals.totalCost,
      discountType: activeCart.discountType,
      discountValue: Number(activeCart.discountValue) || 0,
      discountAmount: totals.discountAmount,
      taxRate: totals.taxRate,
      taxAmount: totals.taxAmount,
      total: totals.total,
      paid,
      change,
      status: 'Selesai'
    };

    state.transactions.unshift(tx);
    saveState();
    activeCart = createEmptyCart();
    $('payment-dialog').close();
    updateHeaderBadges();
    renderPOS();
    showReceipt(tx);
    toast(`Transaksi ${tx.invoiceNo} selesai!`, 'success');
  }

  function showReceipt(tx) {
    currentReceiptTx = tx;
    const s = state.settings;
    const itemsHtml = tx.items.map((i) => `
      <div>
        <div class="receipt-item-name">${esc(i.name)}</div>
        <div class="receipt-line">
          <span>${i.qty} × ${esc(formatRp(i.price))}</span>
          <span>${esc(formatRp(i.price * i.qty))}</span>
        </div>
        ${i.note ? `<div class="receipt-item-note">Catatan: ${esc(i.note)}</div>` : ''}
      </div>
    `).join('');

    $('receipt-content').innerHTML = `
      <div class="receipt-head">
        <strong>${esc(s.storeName)}</strong>
        ${s.storeAddress ? `<p>${esc(s.storeAddress)}</p>` : ''}
        ${s.storePhone ? `<p>Telp: ${esc(s.storePhone)}</p>` : ''}
      </div>
      <hr class="receipt-divider">
      <div class="receipt-meta">
        <div class="receipt-line"><span>No.</span><span>${esc(tx.invoiceNo)}</span></div>
        <div class="receipt-line"><span>Waktu</span><span>${esc(dateTimeFmt.format(new Date(tx.createdAt)))}</span></div>
        <div class="receipt-line"><span>Tipe</span><span>${esc(tx.orderType)}</span></div>
        <div class="receipt-line"><span>Pelanggan</span><span>${esc(tx.customer || 'Umum')}</span></div>
        <div class="receipt-line"><span>Bayar</span><span>${esc(tx.paymentMethod)}${tx.paymentRef ? ` (${esc(tx.paymentRef)})` : ''}</span></div>
      </div>
      <hr class="receipt-divider">
      <div class="receipt-items">${itemsHtml}</div>
      <hr class="receipt-divider">
      <div class="receipt-totals">
        <div class="receipt-line"><span>Subtotal</span><span>${esc(formatRp(tx.subtotal))}</span></div>
        ${tx.discountAmount > 0 ? `<div class="receipt-line"><span>Diskon</span><span>-${esc(formatRp(tx.discountAmount))}</span></div>` : ''}
        ${tx.taxAmount > 0 ? `<div class="receipt-line"><span>PPN (${tx.taxRate}%)</span><span>${esc(formatRp(tx.taxAmount))}</span></div>` : ''}
        <div class="receipt-line receipt-grand"><span>TOTAL</span><span>${esc(formatRp(tx.total))}</span></div>
        <div class="receipt-line"><span>Diterima</span><span>${esc(formatRp(tx.paid))}</span></div>
        <div class="receipt-line"><span>Kembalian</span><span>${esc(formatRp(tx.change))}</span></div>
      </div>
      ${tx.status === 'Dibatalkan' ? '<div class="receipt-status-stamp">DIBATALKAN / REFUND</div>' : ''}
      <hr class="receipt-divider">
      <div class="receipt-foot">${esc(s.receiptFooter || 'Terima kasih!')}</div>
    `;
    $('receipt-dialog').showModal();
  }

  async function copyReceiptText() {
    if (!currentReceiptTx) return;
    const tx = currentReceiptTx;
    const s = state.settings;
    const lines = [
      s.storeName,
      s.storeAddress,
      '--------------------------------',
      `No: ${tx.invoiceNo}`,
      `Waktu: ${dateTimeFmt.format(new Date(tx.createdAt))}`,
      `Pelanggan: ${tx.customer || 'Umum'} (${tx.orderType})`,
      '--------------------------------',
      ...tx.items.map((i) => `${i.name}\n  ${i.qty} x ${formatRp(i.price)} = ${formatRp(i.price * i.qty)}`),
      '--------------------------------',
      `Subtotal: ${formatRp(tx.subtotal)}`,
      tx.discountAmount > 0 ? `Diskon: -${formatRp(tx.discountAmount)}` : null,
      tx.taxAmount > 0 ? `PPN (${tx.taxRate}%): ${formatRp(tx.taxAmount)}` : null,
      `TOTAL: ${formatRp(tx.total)}`,
      `Metode: ${tx.paymentMethod}`,
      `Diterima: ${formatRp(tx.paid)}`,
      `Kembalian: ${formatRp(tx.change)}`,
      tx.status === 'Dibatalkan' ? 'STATUS: DIBATALKAN' : null,
      '--------------------------------',
      s.receiptFooter || 'Terima kasih!'
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      toast('Ringkasan struk disalin ke clipboard.', 'success');
    } catch {
      toast('Browser tidak mengizinkan akses clipboard.', 'error');
    }
  }

  // ==================== HISTORY ====================
  function renderHistory() {
    const query = $('history-search').value.trim().toLowerCase();
    const method = $('history-method').value;
    const status = $('history-status').value;

    const list = state.transactions.filter((tx) => {
      const matchMethod = method === 'all' || tx.paymentMethod === method;
      const matchStatus = status === 'all' || tx.status === status;
      const matchQuery = !query
        || tx.invoiceNo.toLowerCase().includes(query)
        || (tx.customer || '').toLowerCase().includes(query)
        || tx.items.some((i) => i.name.toLowerCase().includes(query));
      return matchMethod && matchStatus && matchQuery;
    });

    const tbody = $('history-tbody');
    if (list.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8" style="text-align:center; padding: 2.5rem; color: var(--ink-muted);">
            Tidak ada transaksi yang cocok dengan filter.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = list.map((tx) => {
      const itemSummary = tx.items.reduce((sum, i) => sum + i.qty, 0);
      const isDone = tx.status === 'Selesai';
      return `
        <tr>
          <th scope="row" class="mono">${esc(tx.invoiceNo)}</th>
          <td data-label="Waktu" class="num">${esc(dateTimeFmt.format(new Date(tx.createdAt)))}</td>
          <td data-label="Pelanggan">${esc(tx.customer || 'Umum')} <span class="badge badge-neutral">${esc(tx.orderType)}</span></td>
          <td data-label="Item" class="num">${itemSummary} item</td>
          <td data-label="Metode"><span class="badge badge-neutral">${esc(tx.paymentMethod)}</span></td>
          <td data-label="Total" class="num"><strong>${esc(formatRp(tx.total))}</strong></td>
          <td data-label="Status">
            <span class="badge ${isDone ? 'badge-success' : 'badge-danger'}">${esc(tx.status)}</span>
          </td>
          <td class="col-actions">
            <div class="row-actions">
              <button type="button" class="btn-secondary btn-sm" data-view-tx="${esc(tx.id)}">Struk</button>
              ${isDone ? `<button type="button" class="btn-danger-outline btn-sm" data-cancel-tx="${esc(tx.id)}">Batal</button>` : ''}
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  async function cancelTransaction(txId) {
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx || tx.status === 'Dibatalkan') return;
    const confirmed = await askConfirm({
      title: 'Batalkan Transaksi',
      message: `Batalkan ${tx.invoiceNo} (${formatRp(tx.total)})? Stok produk yang terjual akan dikembalikan otomatis.`,
      okLabel: 'Ya, Batalkan',
      danger: true
    });
    if (!confirmed) return;

    tx.status = 'Dibatalkan';
    tx.items.forEach((item) => {
      const prod = getProduct(item.productId);
      if (prod) prod.stock += item.qty;
    });
    saveState();
    updateHeaderBadges();
    renderHistory();
    toast(`${tx.invoiceNo} dibatalkan dan stok dikembalikan.`, 'success');
  }

  function exportTransactionsCsv() {
    if (state.transactions.length === 0) {
      toast('Belum ada transaksi untuk diekspor.', 'error');
      return;
    }
    const headers = ['No Struk', 'Waktu', 'Tipe', 'Pelanggan', 'Metode', 'Subtotal', 'Diskon', 'PPN', 'Total', 'Status', 'Item'];
    const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = state.transactions.map((tx) => [
      tx.invoiceNo,
      new Date(tx.createdAt).toLocaleString('id-ID'),
      tx.orderType,
      tx.customer,
      tx.paymentMethod,
      tx.subtotal,
      tx.discountAmount,
      tx.taxAmount,
      tx.total,
      tx.status,
      tx.items.map((i) => `${i.name} x${i.qty}`).join('; ')
    ].map(escapeCsv).join(','));

    const csv = '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-kasirkita-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast('File CSV berhasil diunduh.', 'success');
  }

  // ==================== PRODUCTS MANAGEMENT ====================
  function populateCategorySelects() {
    const filterSel = $('product-manage-category');
    const currentFilter = filterSel.value || 'all';
    filterSel.innerHTML = `<option value="all">Semua Kategori</option>` +
      state.categories.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    filterSel.value = currentFilter;

    const formSel = $('prod-category');
    formSel.innerHTML = state.categories.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  }

  function renderProductsTable() {
    populateCategorySelects();
    const query = $('product-manage-search').value.trim().toLowerCase();
    const cat = $('product-manage-category').value;
    const onlyLow = $('filter-low-stock').checked;

    const list = state.products.filter((p) => {
      const matchCat = cat === 'all' || p.category === cat;
      const matchLow = !onlyLow || p.stock <= LOW_STOCK_THRESHOLD;
      const matchQuery = !query
        || p.name.toLowerCase().includes(query)
        || p.sku.toLowerCase().includes(query);
      return matchCat && matchLow && matchQuery;
    });

    const tbody = $('products-tbody');
    if (list.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="7" style="text-align:center; padding: 2.5rem; color: var(--ink-muted);">
            Tidak ada produk yang cocok dengan filter.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = list.map((p) => {
      const badgeClass = p.stock <= 0 ? 'badge-danger' : p.stock <= LOW_STOCK_THRESHOLD ? 'badge-warn' : 'badge-success';
      const stockLabel = p.stock <= 0 ? 'Habis (0)' : p.stock <= LOW_STOCK_THRESHOLD ? `Menipis (${p.stock})` : `${p.stock}`;
      return `
        <tr>
          <th scope="row">
            <div class="product-cell">
              <span class="product-monogram swatch-${esc(p.color || 'teal')}" aria-hidden="true">${esc(monogram(p.name))}</span>
              <span>${esc(p.name)}</span>
            </div>
          </th>
          <td data-label="SKU" class="mono">${esc(p.sku)}</td>
          <td data-label="Kategori"><span class="badge badge-neutral">${esc(p.category)}</span></td>
          <td data-label="Modal" class="num">${esc(formatRp(p.cost || 0))}</td>
          <td data-label="Harga Jual" class="num"><strong>${esc(formatRp(p.price))}</strong></td>
          <td data-label="Stok"><span class="badge ${badgeClass} num">${esc(stockLabel)}</span></td>
          <td class="col-actions">
            <div class="row-actions">
              <button type="button" class="btn-secondary btn-sm" data-restock-id="${esc(p.id)}" title="Tambah 10 stok">+10 Stok</button>
              <button type="button" class="btn-secondary btn-sm" data-edit-prod="${esc(p.id)}">Edit</button>
              <button type="button" class="btn-danger-outline btn-sm" data-del-prod="${esc(p.id)}">Hapus</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function openProductDialog(product = null) {
    populateCategorySelects();
    $('prod-form-error').textContent = '';
    $('product-dialog-title').textContent = product ? 'Edit Produk' : 'Tambah Produk';
    $('prod-id').value = product ? product.id : '';
    $('prod-name').value = product ? product.name : '';
    $('prod-sku').value = product ? product.sku : '';
    $('prod-category').value = product ? product.category : state.categories[0];
    $('prod-price').value = product ? String(product.price) : '';
    $('prod-cost').value = product ? String(product.cost || 0) : '';
    $('prod-stock').value = product ? String(product.stock) : '20';
    $('prod-color').value = product ? (product.color || 'teal') : 'teal';
    $('product-dialog').showModal();
  }

  function saveProductForm(e) {
    e.preventDefault();
    const id = $('prod-id').value;
    const name = $('prod-name').value.trim();
    const sku = $('prod-sku').value.trim().toUpperCase();
    const category = $('prod-category').value;
    const price = Number($('prod-price').value);
    const cost = Number($('prod-cost').value || 0);
    const stock = parseInt($('prod-stock').value, 10);
    const color = $('prod-color').value;

    if (!name) {
      $('prod-form-error').textContent = 'Nama produk wajib diisi.';
      $('prod-name').focus();
      return;
    }
    if (!sku) {
      $('prod-form-error').textContent = 'SKU wajib diisi.';
      $('prod-sku').focus();
      return;
    }
    const duplicateSku = state.products.find((p) => p.sku.toUpperCase() === sku && p.id !== id);
    if (duplicateSku) {
      $('prod-form-error').textContent = `SKU "${sku}" sudah dipakai oleh ${duplicateSku.name}.`;
      $('prod-sku').focus();
      return;
    }
    if (Number.isNaN(price) || price < 0) {
      $('prod-form-error').textContent = 'Harga jual tidak valid.';
      $('prod-price').focus();
      return;
    }
    if (Number.isNaN(stock) || stock < 0) {
      $('prod-form-error').textContent = 'Stok harus berupa angka 0 atau lebih.';
      $('prod-stock').focus();
      return;
    }

    if (id) {
      const existing = getProduct(id);
      if (existing) {
        Object.assign(existing, { name, sku, category, price, cost, stock, color });
      }
      toast(`Produk "${name}" diperbarui.`, 'success');
    } else {
      state.products.unshift({
        id: `p-${Date.now()}`,
        name, sku, category, price, cost, stock, color
      });
      toast(`Produk "${name}" ditambahkan.`, 'success');
    }

    saveState();
    $('product-dialog').close();
    updateHeaderBadges();
    renderProductsTable();
  }

  async function deleteProduct(productId) {
    const prod = getProduct(productId);
    if (!prod) return;
    const confirmed = await askConfirm({
      title: 'Hapus Produk',
      message: `Hapus "${prod.name}" dari katalog? Riwayat transaksi lama tidak akan berubah.`,
      okLabel: 'Hapus',
      danger: true
    });
    if (!confirmed) return;

    state.products = state.products.filter((p) => p.id !== productId);
    activeCart.items = activeCart.items.filter((i) => i.productId !== productId);
    saveState();
    updateHeaderBadges();
    renderProductsTable();
    toast(`"${prod.name}" dihapus.`, 'success');
  }

  // ==================== REPORTS ====================
  function renderReports() {
    document.querySelectorAll('.period-btn').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.period === reportPeriod));
    });

    const now = new Date();
    const startOf7d = new Date(now);
    startOf7d.setHours(0, 0, 0, 0);
    startOf7d.setDate(startOf7d.getDate() - 6);

    const periodTxs = state.transactions.filter((tx) => {
      if (reportPeriod === 'today') return sameDay(tx.createdAt, now);
      if (reportPeriod === '7d') return new Date(tx.createdAt) >= startOf7d;
      return true;
    });

    const doneTxs = periodTxs.filter((tx) => tx.status === 'Selesai');
    const canceledCount = periodTxs.filter((tx) => tx.status === 'Dibatalkan').length;

    const revenue = doneTxs.reduce((s, t) => s + t.total, 0);
    const totalCost = doneTxs.reduce((s, t) => s + (t.totalCost || 0), 0);
    const netBeforeTax = doneTxs.reduce((s, t) => s + Math.max(0, t.subtotal - t.discountAmount), 0);
    const profit = Math.max(0, netBeforeTax - totalCost);
    const margin = netBeforeTax > 0 ? Math.round((profit / netBeforeTax) * 100) : 0;
    const avgOrder = doneTxs.length > 0 ? revenue / doneTxs.length : 0;
    const itemsSold = doneTxs.reduce((s, t) => s + t.items.reduce((a, i) => a + i.qty, 0), 0);

    $('kpi-revenue').textContent = formatRp(revenue);
    $('kpi-revenue-sub').textContent = `${doneTxs.length} transaksi selesai`;
    $('kpi-profit').textContent = formatRp(profit);
    $('kpi-margin-sub').textContent = `Margin kotor ${margin}%`;
    $('kpi-orders').textContent = String(doneTxs.length);
    $('kpi-avg-sub').textContent = `Rata-rata ${formatRp(avgOrder)}`;
    $('kpi-items').textContent = numberFmt.format(itemsSold);
    $('kpi-canceled-sub').textContent = `${canceledCount} dibatalkan`;

    // 7-day bar chart
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const dayTotal = state.transactions
        .filter((tx) => tx.status === 'Selesai' && sameDay(tx.createdAt, d))
        .reduce((s, t) => s + t.total, 0);
      days.push({ label: shortDateFmt.format(d), total: dayTotal });
    }
    const maxDay = Math.max(...days.map((d) => d.total), 1);
    $('daily-sales-chart').innerHTML = days.map((d) => {
      const pct = d.total > 0 ? Math.max(6, Math.round((d.total / maxDay) * 100)) : 0;
      return `
        <div class="bar-col" title="${esc(d.label)}: ${esc(formatRp(d.total))}">
          <span class="bar-val">${d.total > 0 ? esc(formatCompactRp(d.total)) : '—'}</span>
          <div class="bar-track">
            <div class="bar-fill${d.total === 0 ? ' is-zero' : ''}" style="height:${pct}%"></div>
          </div>
          <span class="bar-label">${esc(d.label)}</span>
        </div>
      `;
    }).join('');

    // Payment breakdown
    const methods = ['Tunai', 'QRIS', 'Debit', 'Transfer'];
    const payMap = Object.fromEntries(methods.map((m) => [m, { count: 0, total: 0 }]));
    doneTxs.forEach((tx) => {
      const key = payMap[tx.paymentMethod] ? tx.paymentMethod : 'Tunai';
      payMap[key].count += 1;
      payMap[key].total += tx.total;
    });
    const maxPay = Math.max(...Object.values(payMap).map((v) => v.total), 1);
    $('payment-breakdown').innerHTML = methods.map((m) => {
      const info = payMap[m];
      const pct = revenue > 0 ? Math.round((info.total / revenue) * 100) : 0;
      const barPct = info.total > 0 ? Math.max(4, Math.round((info.total / maxPay) * 100)) : 0;
      return `
        <div class="breakdown-row">
          <div class="breakdown-meta">
            <span>${esc(m)} · ${info.count}x (${pct}%)</span>
            <strong>${esc(formatRp(info.total))}</strong>
          </div>
          <div class="meter"><div class="meter-fill" style="width:${barPct}%"></div></div>
        </div>
      `;
    }).join('');

    // Top products
    const productStats = new Map();
    doneTxs.forEach((tx) => {
      tx.items.forEach((item) => {
        const prev = productStats.get(item.productId) || { name: item.name, qty: 0, total: 0 };
        prev.qty += item.qty;
        prev.total += item.price * item.qty;
        productStats.set(item.productId, prev);
      });
    });
    const topList = Array.from(productStats.values()).sort((a, b) => b.qty - a.qty).slice(0, 5);
    const topEl = $('top-products-list');
    if (topList.length === 0) {
      topEl.innerHTML = `<li style="color:var(--ink-muted); font-size:0.86rem;">Belum ada penjualan pada periode ini.</li>`;
    } else {
      topEl.innerHTML = topList.map((item, idx) => `
        <li class="ranking-item">
          <span class="rank-num">${idx + 1}</span>
          <div class="rank-info">
            <strong>${esc(item.name)}</strong>
            <span>${item.qty} terjual</span>
          </div>
          <span class="rank-val">${esc(formatRp(item.total))}</span>
        </li>
      `).join('');
    }

    // Low stock alerts
    const lowProducts = state.products.filter((p) => p.stock <= LOW_STOCK_THRESHOLD).sort((a, b) => a.stock - b.stock);
    const alertEl = $('stock-alerts-list');
    if (lowProducts.length === 0) {
      alertEl.innerHTML = `<p style="margin:0; color:var(--success); font-size:0.88rem; font-weight:600;">Semua stok produk dalam kondisi aman.</p>`;
    } else {
      alertEl.innerHTML = lowProducts.map((p) => `
        <div class="stock-alert-item">
          <div>
            <strong>${esc(p.name)}</strong>
            <span>${esc(p.sku)} · Sisa ${p.stock}</span>
          </div>
          <button type="button" class="btn-secondary btn-sm" data-report-restock="${esc(p.id)}">+10 Stok</button>
        </div>
      `).join('');
    }
  }

  // ==================== SETTINGS ====================
  function openSettingsDialog() {
    const s = state.settings;
    $('set-store-name').value = s.storeName || '';
    $('set-store-address').value = s.storeAddress || '';
    $('set-store-phone').value = s.storePhone || '';
    $('set-tax-enabled').checked = Boolean(s.taxEnabled);
    $('set-tax-rate').value = String(s.taxRate ?? 11);
    $('set-receipt-footer').value = s.receiptFooter || '';
    $('settings-dialog').showModal();
  }

  function saveSettingsForm(e) {
    e.preventDefault();
    state.settings = {
      storeName: $('set-store-name').value.trim() || 'KasirKita',
      storeAddress: $('set-store-address').value.trim(),
      storePhone: $('set-store-phone').value.trim(),
      taxEnabled: $('set-tax-enabled').checked,
      taxRate: Math.max(0, Math.min(50, Number($('set-tax-rate').value) || 0)),
      receiptFooter: $('set-receipt-footer').value.trim()
    };
    saveState();
    updateHeaderBadges();
    renderCart();
    $('settings-dialog').close();
    toast('Pengaturan toko disimpan.', 'success');
  }

  async function resetDemoData() {
    const confirmed = await askConfirm({
      title: 'Reset Data Demo',
      message: 'Semua produk baru, transaksi, dan pengaturan akan dikembalikan ke data awal. Lanjutkan?',
      okLabel: 'Reset Data',
      danger: true
    });
    if (!confirmed) return;

    state = cloneSeed();
    activeCart = createEmptyCart();
    saveState();
    $('settings-dialog').close();
    updateHeaderBadges();
    switchView(activeView);
    toast('Data demo berhasil direset.', 'success');
  }

  // ==================== CLOCK ====================
  function startClock() {
    const tick = () => {
      $('live-clock').textContent = clockFmt.format(new Date());
    };
    tick();
    setInterval(tick, 1000);
  }

  // ==================== EVENT BINDING ====================
  function bindEvents() {
    // Navigation
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    // Topbar actions
    $('btn-held-orders').addEventListener('click', openHeldOrdersDialog);
    $('btn-settings').addEventListener('click', openSettingsDialog);

    // Prevent form submit reload on search bars
    ['pos-search-form', 'history-search-form', 'product-search-form'].forEach((id) => {
      $(id).addEventListener('submit', (e) => e.preventDefault());
    });

    // POS search & categories
    $('pos-search').addEventListener('input', renderProductGrid);
    $('category-bar').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-category]');
      if (!btn) return;
      activeCategory = btn.dataset.category;
      renderCategoryBar();
      renderProductGrid();
    });

    // Add to cart
    $('product-grid').addEventListener('click', (e) => {
      const card = e.target.closest('[data-add-id]');
      if (!card || card.disabled) return;
      addToCart(card.dataset.addId);
    });

    // Cart controls
    $('cart-items').addEventListener('click', (e) => {
      const qtyBtn = e.target.closest('[data-qty-action]');
      if (qtyBtn) {
        updateCartQty(qtyBtn.dataset.id, qtyBtn.dataset.qtyAction === 'inc' ? 1 : -1);
        return;
      }
      const remBtn = e.target.closest('[data-remove-id]');
      if (remBtn) {
        removeFromCart(remBtn.dataset.removeId);
      }
    });

    $('cart-items').addEventListener('input', (e) => {
      const noteInput = e.target.closest('[data-note-id]');
      if (!noteInput) return;
      const line = activeCart.items.find((i) => i.productId === noteInput.dataset.noteId);
      if (line) line.note = noteInput.value;
    });

    document.querySelectorAll('input[name="orderType"]').forEach((radio) => {
      radio.addEventListener('change', (e) => {
        activeCart.orderType = e.target.value;
      });
    });

    $('customer-name').addEventListener('input', (e) => {
      activeCart.customer = e.target.value;
    });

    document.querySelectorAll('.disc-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCart.discountType = btn.dataset.discType;
        renderCart();
      });
    });

    $('discount-value').addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      activeCart.discountValue = Number.isFinite(v) && v >= 0 ? v : 0;
      renderCart();
    });

    $('btn-hold-order').addEventListener('click', holdCurrentOrder);

    $('btn-clear-cart').addEventListener('click', async () => {
      if (activeCart.items.length === 0) return;
      const ok = await askConfirm({
        title: 'Kosongkan Keranjang',
        message: 'Hapus semua item di pesanan aktif saat ini?',
        okLabel: 'Kosongkan',
        danger: true
      });
      if (!ok) return;
      activeCart = createEmptyCart();
      renderPOS();
    });

    // Mobile cart drawer
    $('btn-open-cart-mobile').addEventListener('click', () => toggleMobileCart(true));
    $('btn-close-cart-mobile').addEventListener('click', () => toggleMobileCart(false));
    $('cart-backdrop').addEventListener('click', () => toggleMobileCart(false));

    // Held orders actions
    $('held-orders-list').addEventListener('click', (e) => {
      const resumeBtn = e.target.closest('[data-resume-hold]');
      if (resumeBtn) {
        const id = resumeBtn.dataset.resumeHold;
        const idx = state.heldOrders.findIndex((h) => h.id === id);
        if (idx === -1) return;
        const [found] = state.heldOrders.splice(idx, 1);
        activeCart = found.cart;
        saveState();
        updateHeaderBadges();
        $('held-dialog').close();
        switchView('pos');
        toast(`Pesanan "${found.label}" dimuat kembali.`, 'success');
        return;
      }
      const delBtn = e.target.closest('[data-delete-hold]');
      if (delBtn) {
        state.heldOrders = state.heldOrders.filter((h) => h.id !== delBtn.dataset.deleteHold);
        saveState();
        updateHeaderBadges();
        openHeldOrdersDialog();
      }
    });

    // Payment flow
    $('btn-open-payment').addEventListener('click', openPaymentDialog);
    document.querySelectorAll('input[name="paymentMethod"]').forEach((r) => {
      r.addEventListener('change', syncPaymentMethodUI);
    });
    $('quick-cash-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cash-val]');
      if (!btn) return;
      $('cash-received').value = numberFmt.format(Number(btn.dataset.cashVal));
      $('cash-error').textContent = '';
      updateChangeDisplay();
    });
    $('cash-received').addEventListener('input', (e) => {
      const digits = parseDigits(e.target.value);
      e.target.value = digits > 0 ? numberFmt.format(digits) : '';
      $('cash-error').textContent = '';
      updateChangeDisplay();
    });
    $('payment-form').addEventListener('submit', completePayment);

    // Receipt actions
    $('btn-print-receipt').addEventListener('click', () => window.print());
    $('btn-copy-receipt').addEventListener('click', copyReceiptText);

    // History actions
    $('history-search').addEventListener('input', renderHistory);
    $('history-method').addEventListener('change', renderHistory);
    $('history-status').addEventListener('change', renderHistory);
    $('btn-export-csv').addEventListener('click', exportTransactionsCsv);
    $('history-tbody').addEventListener('click', (e) => {
      const viewBtn = e.target.closest('[data-view-tx]');
      if (viewBtn) {
        const tx = state.transactions.find((t) => t.id === viewBtn.dataset.viewTx);
        if (tx) showReceipt(tx);
        return;
      }
      const cancelBtn = e.target.closest('[data-cancel-tx]');
      if (cancelBtn) {
        cancelTransaction(cancelBtn.dataset.cancelTx);
      }
    });

    // Products management
    $('btn-add-product').addEventListener('click', () => openProductDialog(null));
    $('product-manage-search').addEventListener('input', renderProductsTable);
    $('product-manage-category').addEventListener('change', renderProductsTable);
    $('filter-low-stock').addEventListener('change', renderProductsTable);
    $('product-form').addEventListener('submit', saveProductForm);
    $('products-tbody').addEventListener('click', (e) => {
      const restockBtn = e.target.closest('[data-restock-id]');
      if (restockBtn) {
        const prod = getProduct(restockBtn.dataset.restockId);
        if (!prod) return;
        prod.stock += 10;
        saveState();
        updateHeaderBadges();
        renderProductsTable();
        toast(`Stok ${prod.name} ditambah +10 (kini ${prod.stock}).`, 'success');
        return;
      }
      const editBtn = e.target.closest('[data-edit-prod]');
      if (editBtn) {
        const prod = getProduct(editBtn.dataset.editProd);
        if (prod) openProductDialog(prod);
        return;
      }
      const delBtn = e.target.closest('[data-del-prod]');
      if (delBtn) deleteProduct(delBtn.dataset.delProd);
    });

    // Reports
    document.querySelectorAll('.period-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        reportPeriod = btn.dataset.period;
        renderReports();
      });
    });
    $('stock-alerts-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-report-restock]');
      if (!btn) return;
      const prod = getProduct(btn.dataset.reportRestock);
      if (!prod) return;
      prod.stock += 10;
      saveState();
      updateHeaderBadges();
      renderReports();
      toast(`Stok ${prod.name} ditambah +10.`, 'success');
    });

    // Settings
    $('settings-form').addEventListener('submit', saveSettingsForm);
    $('btn-reset-demo').addEventListener('click', resetDemoData);

    // Keyboard shortcuts (only when no dialog/input is focused)
    document.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      const anyModalOpen = Boolean(document.querySelector('dialog[open]'));
      if (anyModalOpen) return;

      if (e.key === '/' && !typing && activeView === 'pos') {
        e.preventDefault();
        $('pos-search').focus();
      }
      if (e.key === 'F2' && activeView === 'pos' && activeCart.items.length > 0) {
        e.preventDefault();
        openPaymentDialog();
      }
    });
  }

  // ==================== INIT ====================
  setupDialogs();
  bindEvents();
  startClock();
  updateHeaderBadges();
  renderPOS();
})();

