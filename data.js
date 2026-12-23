/* Data awal (seed) untuk KasirKita Point of Sale */
window.KASIRKITA_SEED = (() => {
  const categories = ['Kopi', 'Non-Kopi', 'Makanan', 'Pastry & Snack'];

  const settings = {
    storeName: 'KasirKita Coffee & Eatery',
    storeAddress: 'Jl. Melati Raya No. 18, Jakarta Selatan',
    storePhone: '0812-3456-7890',
    taxEnabled: true,
    taxRate: 11,
    receiptFooter: 'Terima kasih telah berkunjung! Sampai jumpa lagi.'
  };

  const products = [
    { id: 'p-1', sku: 'KOP-001', name: 'Kopi Susu Gula Aren', category: 'Kopi', price: 22000, cost: 9000, stock: 42, color: 'amber' },
    { id: 'p-2', sku: 'KOP-002', name: 'Americano Dingin', category: 'Kopi', price: 18000, cost: 6000, stock: 50, color: 'amber' },
    { id: 'p-3', sku: 'KOP-003', name: 'Caffè Latte', category: 'Kopi', price: 26000, cost: 10500, stock: 28, color: 'terracotta' },
    { id: 'p-4', sku: 'KOP-004', name: 'Cappuccino Panas', category: 'Kopi', price: 25000, cost: 10000, stock: 31, color: 'amber' },
    { id: 'p-5', sku: 'KOP-005', name: 'V60 Manual Brew', category: 'Kopi', price: 30000, cost: 12000, stock: 5, color: 'terracotta' },
    { id: 'p-6', sku: 'NON-001', name: 'Matcha Latte', category: 'Non-Kopi', price: 28000, cost: 12000, stock: 24, color: 'sage' },
    { id: 'p-7', sku: 'NON-002', name: 'Cokelat Klasik Dingin', category: 'Non-Kopi', price: 24000, cost: 9500, stock: 20, color: 'berry' },
    { id: 'p-8', sku: 'NON-003', name: 'Lychee Tea', category: 'Non-Kopi', price: 20000, cost: 7000, stock: 36, color: 'teal' },
    { id: 'p-9', sku: 'NON-004', name: 'Lemon Soda Mint', category: 'Non-Kopi', price: 19000, cost: 6000, stock: 4, color: 'teal' },
    { id: 'p-10', sku: 'MKN-001', name: 'Nasi Goreng Kampung', category: 'Makanan', price: 35000, cost: 16000, stock: 18, color: 'terracotta' },
    { id: 'p-11', sku: 'MKN-002', name: 'Mie Tek-Tek Spesial', category: 'Makanan', price: 32000, cost: 14500, stock: 15, color: 'amber' },
    { id: 'p-12', sku: 'MKN-003', name: 'Rice Bowl Chicken Katsu', category: 'Makanan', price: 38000, cost: 18000, stock: 12, color: 'indigo' },
    { id: 'p-13', sku: 'PST-001', name: 'Croissant Butter', category: 'Pastry & Snack', price: 22000, cost: 9500, stock: 16, color: 'amber' },
    { id: 'p-14', sku: 'PST-002', name: 'Pisang Goreng Keju', category: 'Pastry & Snack', price: 20000, cost: 8000, stock: 3, color: 'terracotta' },
    { id: 'p-15', sku: 'PST-003', name: 'French Fries Crispy', category: 'Pastry & Snack', price: 23000, cost: 9000, stock: 26, color: 'indigo' },
    { id: 'p-16', sku: 'PST-004', name: 'Roti Bakar Cokelat Keju', category: 'Pastry & Snack', price: 24000, cost: 10000, stock: 0, color: 'berry' }
  ];

  function buildTx(seq, daysAgo, hour, minute, orderType, customer, paymentMethod, items, discountType = 'percent', discountValue = 0, ref = '') {
    const dt = new Date();
    dt.setDate(dt.getDate() - daysAgo);
    dt.setHours(hour, minute, 0, 0);

    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    const invoiceNo = `INV-${yyyy}${mm}${dd}-${String(seq).padStart(3, '0')}`;

    const fullItems = items.map(([pid, qty, note = '']) => {
      const p = products.find((x) => x.id === pid);
      return {
        productId: p.id,
        sku: p.sku,
        name: p.name,
        price: p.price,
        cost: p.cost,
        qty,
        note
      };
    });

    const subtotal = fullItems.reduce((sum, i) => sum + i.price * i.qty, 0);
    const totalCost = fullItems.reduce((sum, i) => sum + i.cost * i.qty, 0);
    const discountAmount = discountType === 'percent'
      ? Math.round(subtotal * (Math.min(100, discountValue) / 100))
      : Math.min(subtotal, Math.round(discountValue));
    const taxable = Math.max(0, subtotal - discountAmount);
    const taxAmount = Math.round(taxable * (settings.taxRate / 100));
    const total = taxable + taxAmount;
    const paid = paymentMethod === 'Tunai' ? Math.ceil(total / 50000) * 50000 : total;

    return {
      id: `tx-seed-${seq}`,
      invoiceNo,
      createdAt: dt.toISOString(),
      orderType,
      customer,
      paymentMethod,
      paymentRef: ref,
      items: fullItems,
      subtotal,
      totalCost,
      discountType,
      discountValue,
      discountAmount,
      taxRate: settings.taxRate,
      taxAmount,
      total,
      paid,
      change: Math.max(0, paid - total),
      status: 'Selesai'
    };
  }

  const transactions = [
    buildTx(101, 0, 9, 15, 'Takeaway', 'Rina', 'QRIS', [['p-1', 2, 'Less sugar'], ['p-13', 1]]),
    buildTx(102, 0, 10, 40, 'Dine-in', 'Meja 3', 'Tunai', [['p-10', 1], ['p-3', 1], ['p-8', 1]], 'percent', 10),
    buildTx(103, 0, 12, 20, 'Delivery', 'Budi S.', 'Transfer', [['p-12', 2], ['p-15', 1], ['p-6', 2]], 'amount', 10000, 'TRF-4812'),
    buildTx(104, 1, 14, 10, 'Dine-in', 'Meja 5', 'Debit', [['p-11', 2], ['p-2', 2], ['p-14', 1]], 'percent', 0, 'CARD-3921'),
    buildTx(105, 1, 17, 30, 'Takeaway', 'Dina', 'QRIS', [['p-1', 3], ['p-7', 1]]),
    buildTx(106, 2, 11, 5, 'Dine-in', 'Meja 1', 'Tunai', [['p-10', 2], ['p-4', 2], ['p-13', 2]]),
    buildTx(107, 3, 15, 50, 'Takeaway', 'Arif', 'QRIS', [['p-5', 2], ['p-15', 1]]),
    buildTx(108, 4, 13, 15, 'Dine-in', 'Meja 2', 'Tunai', [['p-12', 1], ['p-9', 2], ['p-6', 1]]),
    buildTx(109, 5, 16, 45, 'Delivery', 'Maya', 'Transfer', [['p-1', 4], ['p-13', 2], ['p-14', 2]], 'percent', 5, 'TRF-1109'),
    buildTx(110, 6, 10, 20, 'Dine-in', 'Meja 4', 'Debit', [['p-3', 2], ['p-11', 1], ['p-8', 2]], 'percent', 0, 'CARD-7710')
  ];

  return { categories, settings, products, transactions };
})();

