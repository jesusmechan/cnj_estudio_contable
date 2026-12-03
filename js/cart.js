/**
 * Módulo de Carrito de Servicios, Ofertas Navideñas y Comprobante de Pago
 * para CNJ - Integridad Contable. Se integra con CNJStore sin alterar
 * la estructura existente del sitio público.
 */

(function () {
  'use strict';

  const CART_KEY = 'cnj_cart_items_v1';
  const PROMO_KEY = 'cnj_cart_promo_v1';
  // Detecta si la página se abrió con Live Server o file:// y apunta al backend en :3000
  const IS_STATIC_PREVIEW =
    window.location.protocol === 'file:' ||
    ((window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') &&
      window.location.port !== '3000');
  const API_BASE = IS_STATIC_PREVIEW ? 'http://localhost:3000' : '';
  const MP_CONFIG_ENDPOINT = `${API_BASE}/api/payments/config`;
  const MP_CHARGE_ENDPOINT = `${API_BASE}/api/payments/mercadopago/charge`;
  let mpBrickController = null;

  const fmtMoney = (n) =>
    `S/ ${Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  function getCart() {
    try {
      return JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    } catch (e) {
      return [];
    }
  }

  function saveCart(items) {
    localStorage.setItem(CART_KEY, JSON.stringify(items));
    updateBadge();
  }

  function getAppliedPromo() {
    try {
      return JSON.parse(localStorage.getItem(PROMO_KEY) || 'null');
    } catch (e) {
      return null;
    }
  }

  function setAppliedPromo(promo) {
    if (promo) localStorage.setItem(PROMO_KEY, JSON.stringify(promo));
    else localStorage.removeItem(PROMO_KEY);
  }

  function getServiceById(id) {
    if (window.CNJStore) {
      const found = CNJStore.getServices(false).find((s) => s.id === Number(id));
      if (found) return found;
    }
    return null;
  }

  function addItem(serviceId) {
    const svc = getServiceById(serviceId);
    if (!svc) return;
    const items = getCart();
    const existing = items.find((i) => i.id === svc.id);
    // Aplica el descuento porcentual del servicio si existe
    const basePrice = Number(svc.price || 0);
    const discountPercent = Math.min(100, Math.max(0, Number(svc.discountPercent || 0)));
    const finalPrice = Math.round(basePrice * (1 - discountPercent / 100) * 100) / 100;

    if (existing) {
      existing.qty += 1;
      existing.price = finalPrice;
    } else {
      items.push({
        id: svc.id,
        name: svc.name,
        category: svc.category,
        price: finalPrice,
        originalPrice: basePrice,
        discountPercent,
        unit: svc.unit || 'mes',
        image: svc.image,
        qty: 1,
      });
    }
    saveCart(items);
    renderDrawer();
  }

  function updateQty(serviceId, delta) {
    const items = getCart();
    const item = items.find((i) => i.id === Number(serviceId));
    if (!item) return;
    item.qty += delta;
    const next = item.qty <= 0 ? items.filter((i) => i.id !== Number(serviceId)) : items;
    saveCart(next);
    renderDrawer();
  }

  function removeItem(serviceId) {
    saveCart(getCart().filter((i) => i.id !== Number(serviceId)));
    renderDrawer();
  }

  function updateBadge() {
    const count = getCart().reduce((s, i) => s + i.qty, 0);
    document.querySelectorAll('.js-cart-badge').forEach((el) => {
      el.textContent = String(count);
      el.classList.toggle('hidden', count === 0);
    });
  }

  function injectCartUI() {
    if (document.getElementById('cnjCartDrawer')) return;

    // Estilos de impresión: solo se imprime el comprobante, no toda la página
    if (!document.getElementById('cnjPrintStyles')) {
      const style = document.createElement('style');
      style.id = 'cnjPrintStyles';
      style.textContent = `
        @media print {
          @page { size: A4; margin: 12mm; }
          body * { visibility: hidden !important; }
          #cnjVoucherModal, #cnjVoucherModal * { visibility: visible !important; }
          #cnjVoucherModal {
            position: absolute !important;
            inset: 0 !important;
            display: block !important;
            padding: 0 !important;
            background: #fff !important;
          }
          #cnjVoucherModal > div {
            box-shadow: none !important;
            max-width: 100% !important;
            max-height: none !important;
            overflow: visible !important;
            border-radius: 0 !important;
          }
          #cnjVoucherModal .voucher-actions { display: none !important; }
        }
      `;
      document.head.appendChild(style);
    }

    const html = `
      <!-- Backdrop y Drawer del Carrito -->
      <div id="cnjCartBackdrop" class="fixed inset-0 z-50 hidden bg-slate-900/50 backdrop-blur-xs"></div>
      <aside id="cnjCartDrawer" class="fixed right-0 top-0 z-50 flex h-full w-full max-w-md translate-x-full flex-col bg-white shadow-2xl transition-transform duration-300" aria-label="Carrito de servicios">
        <div class="flex items-center justify-between border-b border-slate-200 bg-navy px-5 py-4 text-white">
          <div>
            <h2 class="text-base font-bold">Carrito de servicios</h2>
            <p class="text-xs text-white/75">Selecciona servicios y genera tu comprobante</p>
          </div>
          <button type="button" id="cnjCartClose" class="rounded-lg px-2 py-1 text-xl text-white/80 hover:bg-white/10 hover:text-white" aria-label="Cerrar">&times;</button>
        </div>

        <div id="cnjCartBody" class="flex-1 space-y-3 overflow-y-auto p-5"></div>

        <div class="border-t border-slate-200 bg-[#f6f4ef] p-5">
          <div id="cnjCartTotals" class="mb-4 space-y-1 text-sm text-navy"></div>

          <!-- Restricción: requiere usuario registrado para finalizar compra -->
          <div id="cnjCheckoutGate" class="hidden rounded-xl border border-amber-200 bg-amber-50 p-4 text-center">
            <p class="text-xs font-semibold text-navy">Inicia sesión o regístrate para finalizar tu pedido</p>
            <p class="mt-1 text-xs text-slate-600">Debes tener una cuenta de cliente activa para confirmar la compra y generar tu comprobante de pago.</p>
            <div class="mt-3 flex gap-2">
              <button type="button" data-open-client-auth="login" class="flex-1 rounded-full bg-navy py-2 text-xs font-semibold text-white hover:bg-gold">Iniciar sesión</button>
              <button type="button" data-open-client-auth="register" class="flex-1 rounded-full bg-gold py-2 text-xs font-semibold text-white hover:bg-gold-700">Registrarme</button>
            </div>
          </div>

          <form id="cnjCheckoutForm" class="space-y-2.5">
            <div id="cnjClientLoggedBanner" class="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-xs border border-slate-200">
              <span class="text-slate-600">Cliente: <strong id="chkLoggedName" class="text-navy"></strong></span>
              <button type="button" id="chkLogoutClient" class="font-semibold text-red-600 hover:underline">Salir</button>
            </div>
            <input type="text" id="chkName" required placeholder="Nombres y apellidos *" class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <div class="grid grid-cols-2 gap-2">
              <input type="email" id="chkEmail" required placeholder="Correo *" class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              <input type="tel" id="chkPhone" required pattern="[0-9]{9}" placeholder="Teléfono (9 dígitos) *" class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            </div>
            <select id="chkPayMethod" class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value="Mercado Pago">Mercado Pago (Tarjeta / Débito / Yape)</option>
              <option value="Transferencia BCP / BBVA">Transferencia bancaria</option>
              <option value="Yape / Plin">Yape / Plin</option>
              <option value="Pago en oficina">Pago en oficina</option>
            </select>
            <p id="chkPayFeedback" class="hidden rounded-lg px-3 py-2 text-xs font-medium"></p>
            <button type="submit" id="chkSubmitBtn" class="w-full rounded-full bg-[#009ee3] py-2.5 text-sm font-semibold text-white transition hover:bg-[#007eb5]">
              Pagar con Mercado Pago
            </button>
          </form>
        </div>
      </aside>

      <!-- Modal Registro / Inicio de Sesión de Cliente -->
      <div id="cnjClientAuthModal" class="fixed inset-0 z-50 hidden items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
        <div class="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
          <div class="flex items-center justify-between border-b border-slate-200 bg-navy px-5 py-4 text-white">
            <div>
              <h3 class="text-base font-bold">Cuenta de cliente</h3>
              <p class="text-xs text-white/75">Regístrate o inicia sesión para contratar servicios</p>
            </div>
            <button type="button" id="cnjClientAuthClose" class="text-xl text-white/80 hover:text-white">&times;</button>
          </div>
          <div class="p-6">
            <div class="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-[#f6f4ef] p-1 text-xs font-semibold">
              <button type="button" id="tabClientLogin" class="rounded-lg bg-white py-2 text-navy shadow-xs">Iniciar sesión</button>
              <button type="button" id="tabClientRegister" class="rounded-lg py-2 text-slate-500">Crear cuenta</button>
            </div>

            <p id="clientAuthError" class="mb-4 hidden rounded-lg bg-red-50 p-2.5 text-xs font-medium text-red-700"></p>

            <!-- Form Login -->
            <form id="clientLoginForm" class="space-y-3 text-sm">
              <input type="email" id="cliLoginEmail" required placeholder="Correo electrónico *" class="w-full rounded-lg border border-slate-300 px-3 py-2">
              <input type="password" id="cliLoginPass" required placeholder="Contraseña *" class="w-full rounded-lg border border-slate-300 px-3 py-2">
              <button type="submit" class="w-full rounded-full bg-navy py-2.5 text-sm font-semibold text-white hover:bg-gold">Ingresar</button>
            </form>

            <!-- Form Registro -->
            <form id="clientRegisterForm" class="hidden space-y-3 text-sm">
              <input type="text" id="cliRegName" required placeholder="Nombres y apellidos *" class="w-full rounded-lg border border-slate-300 px-3 py-2">
              <input type="email" id="cliRegEmail" required placeholder="Correo electrónico *" class="w-full rounded-lg border border-slate-300 px-3 py-2">
              <input type="tel" id="cliRegPhone" required pattern="[0-9]{9}" placeholder="Teléfono (9 dígitos) *" class="w-full rounded-lg border border-slate-300 px-3 py-2">
              <input type="password" id="cliRegPass" required minlength="6" placeholder="Contraseña (mín. 6 caracteres) *" class="w-full rounded-lg border border-slate-300 px-3 py-2">
              <input type="password" id="cliRegPassConfirm" required minlength="6" placeholder="Confirmar contraseña *" class="w-full rounded-lg border border-slate-300 px-3 py-2">
              <button type="submit" class="w-full rounded-full bg-gold py-2.5 text-sm font-semibold text-white hover:bg-gold-700">Crear cuenta de cliente</button>
            </form>
          </div>
        </div>
      </div>

      <!-- Modal de Pago con Mercado Pago (Card Payment Brick) -->
      <div id="cnjMpModal" class="fixed inset-0 z-50 hidden items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
        <div class="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
          <div class="flex items-center justify-between border-b border-slate-200 bg-navy px-5 py-4 text-white">
            <div>
              <h3 class="text-base font-bold">Pago con Mercado Pago</h3>
              <p id="cnjMpSubtitle" class="text-xs text-white/75">Ingresa los datos de tu tarjeta</p>
            </div>
            <button type="button" id="cnjMpClose" class="text-xl text-white/80 hover:text-white">&times;</button>
          </div>
          <div class="overflow-y-auto p-5">
            <p class="mb-3 rounded-lg bg-sky-50 px-3 py-2 text-[11px] text-sky-900">
              <strong>Prueba:</strong> Tarjeta <code>5031 7557 3453 0604</code> · Titular <code>APRO</code> · Vence <code>11/30</code> · CVV <code>123</code> · DNI <code>12345678</code>
            </p>
            <p id="cnjMpError" class="mb-3 hidden rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700"></p>
            <div id="cnjMpBrickContainer"></div>
          </div>
        </div>
      </div>

      <!-- Modal Comprobante de Pago -->
      <div id="cnjVoucherModal" class="fixed inset-0 z-50 hidden items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
        <div class="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-2xl">
          <div id="cnjVoucherContent" class="p-6"></div>
          <div class="voucher-actions flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3">
            <button type="button" id="cnjVoucherPrint" class="rounded-full bg-navy px-4 py-2 text-xs font-semibold text-white hover:bg-gold">Imprimir / PDF</button>
            <button type="button" id="cnjVoucherClose" class="rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-navy">Cerrar</button>
          </div>
        </div>
      </div>
    `;
    document.body.insertAdjacentHTML('beforeend', html);

    document.getElementById('cnjCartClose').addEventListener('click', closeDrawer);
    document.getElementById('cnjCartBackdrop').addEventListener('click', closeDrawer);
    document.getElementById('cnjVoucherClose').addEventListener('click', closeVoucher);
    document.getElementById('cnjVoucherPrint').addEventListener('click', () => window.print());
    document.getElementById('cnjCheckoutForm').addEventListener('submit', handleCheckout);
    document.getElementById('cnjClientAuthClose').addEventListener('click', closeAuthModal);
    document.getElementById('tabClientLogin').addEventListener('click', () => switchAuthTab('login'));
    document.getElementById('tabClientRegister').addEventListener('click', () => switchAuthTab('register'));

    document.getElementById('chkLogoutClient').addEventListener('click', () => {
      if (window.CNJStore) CNJStore.logoutClient();
      syncClientUI();
      renderDrawer();
    });

    document.getElementById('clientLoginForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const err = document.getElementById('clientAuthError');
      err.classList.add('hidden');
      const res = CNJStore.loginClient(
        document.getElementById('cliLoginEmail').value,
        document.getElementById('cliLoginPass').value
      );
      if (!res.ok) {
        err.textContent = res.message;
        err.classList.remove('hidden');
        return;
      }
      e.target.reset();
      closeAuthModal();
      syncClientUI();
      renderDrawer();
    });

    document.getElementById('clientRegisterForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const err = document.getElementById('clientAuthError');
      err.classList.add('hidden');
      const pass = document.getElementById('cliRegPass').value;
      const passConfirm = document.getElementById('cliRegPassConfirm').value;
      if (pass !== passConfirm) {
        err.textContent = 'Las contraseñas no coinciden. Verifica ambos campos.';
        err.classList.remove('hidden');
        return;
      }
      const res = CNJStore.registerClientAccount({
        fullName: document.getElementById('cliRegName').value,
        email: document.getElementById('cliRegEmail').value,
        phone: document.getElementById('cliRegPhone').value,
        password: pass,
      });
      if (!res.ok) {
        err.textContent = res.message;
        err.classList.remove('hidden');
        return;
      }
      e.target.reset();
      closeAuthModal();
      syncClientUI();
      renderDrawer();
    });
  }

  function switchAuthTab(tab) {
    const isLogin = tab === 'login';
    document.getElementById('clientAuthError').classList.add('hidden');
    document.getElementById('clientLoginForm').classList.toggle('hidden', !isLogin);
    document.getElementById('clientRegisterForm').classList.toggle('hidden', isLogin);
    document.getElementById('tabClientLogin').className = isLogin
      ? 'rounded-lg bg-white py-2 text-navy shadow-xs'
      : 'rounded-lg py-2 text-slate-500';
    document.getElementById('tabClientRegister').className = !isLogin
      ? 'rounded-lg bg-white py-2 text-navy shadow-xs'
      : 'rounded-lg py-2 text-slate-500';
  }

  function openAuthModal(tab) {
    switchAuthTab(tab || 'register');
    const m = document.getElementById('cnjClientAuthModal');
    m.classList.remove('hidden');
    m.classList.add('flex');
  }

  function closeAuthModal() {
    const m = document.getElementById('cnjClientAuthModal');
    m.classList.add('hidden');
    m.classList.remove('flex');
  }

  function syncClientUI() {
    const client = window.CNJStore ? CNJStore.getClientSession() : null;
    // Muestra el nombre completo del cliente logueado en la barra superior
    const chip = document.getElementById('cnjClientNameChip');
    if (chip) {
      chip.classList.toggle('hidden', !client);
      chip.classList.toggle('inline-flex', Boolean(client));
      chip.title = client ? `Cliente conectado: ${client.fullName}` : '';
    }
    // Nombre corto para la barra: primer nombre + primer apellido (ej. "Tania Pinedo")
    const parts = client ? String(client.fullName || '').trim().split(/\s+/) : [];
    const shortName = parts.length >= 3 ? `${parts[0]} ${parts[parts.length - 2]}` : parts.join(' ');
    document.querySelectorAll('.js-client-name').forEach((el) => {
      el.textContent = client ? shortName : '';
    });

    const gate = document.getElementById('cnjCheckoutGate');
    const form = document.getElementById('cnjCheckoutForm');
    if (gate && form) {
      gate.classList.toggle('hidden', Boolean(client));
      form.classList.toggle('hidden', !client);
      if (client) {
        document.getElementById('chkLoggedName').textContent = client.fullName;
        document.getElementById('chkName').value = client.fullName || '';
        document.getElementById('chkEmail').value = client.email || '';
        document.getElementById('chkPhone').value = client.phone || '';
      }
    }
  }

  function openDrawer() {
    renderDrawer();
    document.getElementById('cnjCartBackdrop').classList.remove('hidden');
    document.getElementById('cnjCartDrawer').classList.remove('translate-x-full');
  }

  function closeDrawer() {
    document.getElementById('cnjCartBackdrop').classList.add('hidden');
    document.getElementById('cnjCartDrawer').classList.add('translate-x-full');
  }

  function closeVoucher() {
    const m = document.getElementById('cnjVoucherModal');
    m.classList.add('hidden');
    m.classList.remove('flex');
  }

  function calculateTotals(items, promo) {
    const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
    let discount = 0;
    if (promo && subtotal > 0) {
      if (promo.discountType === 'PERCENTAGE') {
        discount = (subtotal * Number(promo.discountValue || 0)) / 100;
      } else if (promo.discountType === 'FIXED') {
        discount = Math.min(subtotal, Number(promo.discountValue || 0));
      }
    }
    const total = Math.max(0, subtotal - discount);
    return { subtotal, discount, total };
  }

  function renderDrawer() {
    const body = document.getElementById('cnjCartBody');
    const totalsEl = document.getElementById('cnjCartTotals');
    if (!body || !totalsEl) return;

    const items = getCart();
    const promo = getAppliedPromo();

    if (!items.length) {
      body.innerHTML =
        '<div class="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">Tu carrito está vacío. Agrega servicios contables desde el catálogo.</div>';
      totalsEl.innerHTML = '';
      return;
    }

    body.innerHTML = items
      .map(
        (i) => `
        <div class="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
          <img src="${i.image}" alt="${i.name}" class="h-14 w-14 rounded-lg object-cover">
          <div class="min-w-0 flex-1">
            <h4 class="truncate text-sm font-bold text-navy">${i.name}</h4>
            <p class="text-xs font-semibold text-gold">${fmtMoney(i.price)} / ${i.unit}</p>
            <div class="mt-1.5 flex items-center gap-2">
              <button type="button" data-qty-dec="${i.id}" class="h-6 w-6 rounded border border-slate-200 text-xs font-bold text-navy hover:border-gold">−</button>
              <span class="text-xs font-bold text-navy">${i.qty}</span>
              <button type="button" data-qty-inc="${i.id}" class="h-6 w-6 rounded border border-slate-200 text-xs font-bold text-navy hover:border-gold">+</button>
              <button type="button" data-rm-item="${i.id}" class="ml-auto text-xs text-slate-400 hover:text-red-600">Quitar</button>
            </div>
          </div>
        </div>
      `
      )
      .join('');

    body.querySelectorAll('[data-qty-dec]').forEach((b) => b.addEventListener('click', () => updateQty(b.dataset.qtyDec, -1)));
    body.querySelectorAll('[data-qty-inc]').forEach((b) => b.addEventListener('click', () => updateQty(b.dataset.qtyInc, 1)));
    body.querySelectorAll('[data-rm-item]').forEach((b) => b.addEventListener('click', () => removeItem(b.dataset.rmItem)));

    const { subtotal, discount, total } = calculateTotals(items, promo);
    totalsEl.innerHTML = `
      <div class="flex justify-between"><span>Subtotal:</span><span>${fmtMoney(subtotal)}</span></div>
      ${
        promo
          ? `<div class="flex items-center justify-between text-xs text-emerald-700">
              <span>Oferta: ${promo.name} <button type="button" id="removePromoBtn" class="ml-1 underline text-red-600">(quitar)</button></span>
              <span>− ${fmtMoney(discount)}</span>
            </div>`
          : ''
      }
      <div class="flex justify-between border-t border-slate-300 pt-2 text-base font-bold text-navy">
        <span>Total a pagar:</span><span class="text-gold">${fmtMoney(total)}</span>
      </div>
    `;

    const rmPromo = document.getElementById('removePromoBtn');
    if (rmPromo) {
      rmPromo.addEventListener('click', () => {
        setAppliedPromo(null);
        renderDrawer();
      });
    }
  }

  function updateCheckoutButtonUI() {
    const methodEl = document.getElementById('chkPayMethod');
    const submitBtn = document.getElementById('chkSubmitBtn');
    const feedback = document.getElementById('chkPayFeedback');
    if (feedback) feedback.classList.add('hidden');
    if (!methodEl || !submitBtn) return;

    const isMP = methodEl.value === 'Mercado Pago';
    submitBtn.textContent = isMP
      ? 'Pagar con Mercado Pago'
      : 'Confirmar y generar comprobante de pago';
    submitBtn.className = isMP
      ? 'w-full rounded-full bg-[#009ee3] py-2.5 text-sm font-semibold text-white transition hover:bg-[#007eb5]'
      : 'w-full rounded-full bg-gold py-2.5 text-sm font-semibold text-white transition hover:bg-gold-700';
  }

  function showCheckoutFeedback(message, isError) {
    const el = document.getElementById('chkPayFeedback');
    if (!el) return;
    el.textContent = message;
    el.className = isError
      ? 'rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700'
      : 'rounded-lg bg-sky-50 px-3 py-2 text-xs font-medium text-sky-800';
  }

  // Registra el pedido en CNJStore y muestra el comprobante de pago
  function completeOrderAndShowVoucher({ fullName, email, phone, payMethod, items, promo, paymentId }) {
    const { subtotal, discount, total } = calculateTotals(items, promo);

    let refCode = `COMP-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
    if (window.CNJStore) {
      const mpNote = paymentId ? ` Operación MP #${paymentId}.` : '';
      const reqRes = CNJStore.createRequest({
        client: { fullName, email, phone },
        items: items.map((i) => ({ serviceId: i.id, quantity: i.qty })),
        requestType: 'CONTRATACION',
        status: 'Contratado',
        clientNotes: `Pedido desde carrito. Método: ${payMethod}.${mpNote}${promo ? ' Promoción: ' + promo.name : ''}`,
      });
      if (reqRes.ok) {
        refCode = reqRes.request.referenceCode;
        CNJStore.createReceipt({
          referenceCode: refCode,
          client: { fullName, email },
          amount: total,
          paymentDate: CNJStore.formatDateISO(new Date()),
          fileName: `comprobante-${refCode}.pdf`,
          status: 'Validado',
        });
      }
    }

    const voucherHtml = `
      <div class="border-b border-slate-200 pb-4 text-center">
        <img src="assets/logo3.png" alt="CNJ" class="mx-auto mb-2 h-12 w-12 object-contain">
        <h3 class="text-lg font-bold text-navy">CNJ - Integridad Contable</h3>
        <p class="text-xs text-slate-500">RUC: 20601234567 · Av. Javier Prado Oeste 757, San Isidro</p>
        <p class="mt-2 inline-block rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-navy">COMPROBANTE DE PAGO N° ${refCode}</p>
      </div>
      <div class="my-4 grid grid-cols-2 gap-2 text-xs text-slate-600">
        <div><strong class="text-navy">Cliente:</strong> ${fullName}</div>
        <div><strong class="text-navy">Fecha:</strong> ${new Date().toLocaleDateString('es-PE')}</div>
        <div><strong class="text-navy">Correo:</strong> ${email}</div>
        <div><strong class="text-navy">Método:</strong> ${payMethod}${paymentId ? ` (#${paymentId})` : ''}</div>
      </div>
      <table class="w-full border-t border-b border-slate-200 text-left text-xs">
        <thead class="bg-slate-50 text-slate-500">
          <tr><th class="py-2">Servicio</th><th class="py-2 text-center">Cant.</th><th class="py-2 text-right">Importe</th></tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          ${items
            .map(
              (i) =>
                `<tr><td class="py-2 font-medium text-navy">${i.name}</td><td class="py-2 text-center">${i.qty}</td><td class="py-2 text-right">${fmtMoney(i.price * i.qty)}</td></tr>`
            )
            .join('')}
        </tbody>
      </table>
      <div class="mt-4 space-y-1 text-right text-xs">
        <p>Subtotal: <strong>${fmtMoney(subtotal)}</strong></p>
        ${discount > 0 ? `<p class="text-emerald-700">Descuento (${promo.name}): <strong>− ${fmtMoney(discount)}</strong></p>` : ''}
        <p class="text-base font-bold text-navy">Total: <span class="text-gold">${fmtMoney(total)}</span></p>
      </div>
      <p class="mt-4 rounded-lg bg-emerald-50 p-3 text-center text-xs font-medium text-emerald-800">
        Solicitud registrada correctamente. Nuestro equipo validará tu comprobante en el panel administrativo.
      </p>
    `;

    document.getElementById('cnjVoucherContent').innerHTML = voucherHtml;
    const modal = document.getElementById('cnjVoucherModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');

    saveCart([]);
    setAppliedPromo(null);
    closeDrawer();
  }

  async function handleCheckout(e) {
    e.preventDefault();
    if (window.CNJStore && !CNJStore.getClientSession()) {
      openAuthModal('login');
      return;
    }
    const items = getCart();
    if (!items.length) return;

    const fullName = document.getElementById('chkName').value.trim();
    const email = document.getElementById('chkEmail').value.trim();
    const phone = document.getElementById('chkPhone').value.trim();
    const payMethod = document.getElementById('chkPayMethod').value;
    const promo = getAppliedPromo();

    if (payMethod === 'Mercado Pago') {
      const { total } = calculateTotals(items, promo);
      await openMercadoPagoBrick({
        amount: total,
        fullName,
        email,
        phone,
        items,
        promo,
      });
      return;
    }

    completeOrderAndShowVoucher({ fullName, email, phone, payMethod, items, promo });
    e.target.reset();
    updateCheckoutButtonUI();
  }

  // Carga el SDK v2 de Mercado Pago bajo demanda
  function loadMercadoPagoSdk() {
    if (window.MercadoPago) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const existing = document.querySelector('script[src="https://sdk.mercadopago.com/js/v2"]');
      if (existing) {
        existing.addEventListener('load', () => resolve());
        existing.addEventListener('error', () => reject(new Error('No se pudo cargar el SDK de Mercado Pago.')));
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://sdk.mercadopago.com/js/v2';
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('No se pudo cargar el SDK de Mercado Pago.'));
      document.head.appendChild(script);
    });
  }

  function closeMercadoPagoModal() {
    const modal = document.getElementById('cnjMpModal');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }
    if (mpBrickController && typeof mpBrickController.unmount === 'function') {
      try {
        mpBrickController.unmount();
      } catch (_) {}
      mpBrickController = null;
    }
  }

  // Abre el Card Payment Brick de Mercado Pago y procesa el cobro vía Orders API en el backend
  async function openMercadoPagoBrick({ amount, fullName, email, phone, items, promo }) {
    const modal = document.getElementById('cnjMpModal');
    const errorEl = document.getElementById('cnjMpError');
    const subtitleEl = document.getElementById('cnjMpSubtitle');
    const container = document.getElementById('cnjMpBrickContainer');
    if (!modal || !container) return;

    if (errorEl) errorEl.classList.add('hidden');
    if (subtitleEl) subtitleEl.textContent = `Total a pagar: ${fmtMoney(amount)}`;
    container.innerHTML = '<p class="py-6 text-center text-xs text-slate-500">Cargando formulario seguro de Mercado Pago...</p>';

    modal.classList.remove('hidden');
    modal.classList.add('flex');

    try {
      const [cfgRes] = await Promise.all([fetch(MP_CONFIG_ENDPOINT), loadMercadoPagoSdk()]);
      const cfg = await cfgRes.json();
      if (!cfgRes.ok || !cfg.publicKey) {
        throw new Error(cfg.error || 'Mercado Pago no está configurado en el servidor.');
      }

      if (mpBrickController && typeof mpBrickController.unmount === 'function') {
        try {
          mpBrickController.unmount();
        } catch (_) {}
      }
      container.innerHTML = '';

      const mp = new window.MercadoPago(cfg.publicKey, { locale: 'es-PE' });
      const bricksBuilder = mp.bricks();
      const description = items.map((i) => i.name).join(', ').slice(0, 80);

      mpBrickController = await bricksBuilder.create('cardPayment', 'cnjMpBrickContainer', {
        initialization: {
          amount: Number(amount.toFixed(2)),
          payer: {
            email: email || 'comprador.cnjcontable@gmail.com',
          },
        },
        customization: {
          visual: {
            style: { theme: 'default' },
          },
          paymentMethods: {
            maxInstallments: 6,
          },
        },
        callbacks: {
          onReady: () => {},
          onSubmit: async (formData) => {
            if (errorEl) errorEl.classList.add('hidden');
            const chargeRes = await fetch(MP_CHARGE_ENDPOINT, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                amount: Number(amount.toFixed(2)),
                description,
                formData,
              }),
            });
            const chargeData = await chargeRes.json().catch(() => ({}));
            if (!chargeRes.ok || !chargeData.ok) {
              const msg = chargeData.error || 'El pago no fue aprobado.';
              if (errorEl) {
                errorEl.textContent = msg;
                errorEl.classList.remove('hidden');
              }
              throw new Error(msg);
            }

            closeMercadoPagoModal();
            completeOrderAndShowVoucher({
              fullName,
              email,
              phone,
              payMethod: 'Mercado Pago',
              items,
              promo,
              paymentId: chargeData.payment && chargeData.payment.paymentId,
            });
            const checkoutForm = document.getElementById('cnjCheckoutForm');
            if (checkoutForm) checkoutForm.reset();
            updateCheckoutButtonUI();
          },
          onError: (err) => {
            if (errorEl) {
              errorEl.textContent = (err && err.message) || 'Error en el formulario de Mercado Pago.';
              errorEl.classList.remove('hidden');
            }
          },
        },
      });
    } catch (err) {
      container.innerHTML = '';
      if (errorEl) {
        errorEl.textContent = `${err.message} Verifica que el backend (npm start) esté activo.`;
        errorEl.classList.remove('hidden');
      }
    }
  }

  // Renderizar las 3+ Ofertas de Navidad en productos.html
  function renderChristmasOffers() {
    const grid = document.getElementById('christmasOffersGrid');
    if (!grid || !window.CNJStore) return;

    const promos = CNJStore.getPromotions(true);
    if (!promos.length) return;

    grid.innerHTML = promos
      .map((p) => {
        const tag =
          p.discountType === 'PERCENTAGE'
            ? `${p.discountValue}% DSCTO`
            : p.discountType === 'FIXED'
            ? `S/ ${p.discountValue} OFF`
            : 'BENEFICIO NAVIDAD';
        return `
          <article class="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
            <div class="relative h-36 overflow-hidden">
              <img src="${p.image || 'assets/servicios/slider-01.jpg'}" alt="${p.name}" class="h-full w-full object-cover">
              <div class="absolute inset-0 bg-gradient-to-t from-navy/80 to-transparent"></div>
              <span class="absolute left-3 top-3 rounded-full bg-gold px-3 py-1 text-[11px] font-bold uppercase text-white">${tag}</span>
              <span class="absolute bottom-2.5 left-3 text-[11px] font-medium text-white/90">Hasta ${p.endDate}</span>
            </div>
            <div class="flex flex-1 flex-col p-5">
              <h3 class="text-base font-bold text-navy">${p.name}</h3>
              <p class="mt-1.5 flex-1 text-xs leading-relaxed text-slate-500">${p.description}</p>
              <button type="button" data-apply-promo="${p.id}" class="mt-4 w-full rounded-full bg-navy py-2 text-xs font-semibold text-white transition hover:bg-gold">
                Aplicar oferta al carrito
              </button>
            </div>
          </article>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-apply-promo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const promo = promos.find((p) => p.id === Number(btn.dataset.applyPromo));
        if (promo) {
          setAppliedPromo(promo);
          openDrawer();
        }
      });
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    injectCartUI();
    updateBadge();
    syncClientUI();
    renderChristmasOffers();
    updateCheckoutButtonUI();

    const payMethodSelect = document.getElementById('chkPayMethod');
    if (payMethodSelect) {
      payMethodSelect.addEventListener('change', updateCheckoutButtonUI);
    }
    const mpCloseBtn = document.getElementById('cnjMpClose');
    if (mpCloseBtn) {
      mpCloseBtn.addEventListener('click', closeMercadoPagoModal);
    }

    document.addEventListener('click', (e) => {
      const addBtn = e.target.closest('[data-add-to-cart]');
      if (addBtn) {
        addItem(addBtn.dataset.addToCart);
        const orig = addBtn.textContent;
        addBtn.textContent = '✓ Agregado';
        setTimeout(() => (addBtn.textContent = orig), 1100);
      }
      if (e.target.closest('[data-open-cart]')) {
        e.preventDefault();
        syncClientUI();
        openDrawer();
      }
      const authBtn = e.target.closest('[data-open-client-auth]');
      if (authBtn) {
        e.preventDefault();
        openAuthModal(authBtn.dataset.openClientAuth || 'register');
      }
    });
  });

  window.CNJCart = { addItem, openDrawer };
})();
