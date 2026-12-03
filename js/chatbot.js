/**
 * Widget de Chatbot Asesor Virtual para CNJ - Integridad Contable.
 * Se conecta al endpoint backend POST /api/chat (impulsado por Gemini)
 * y permite recomendar y agregar servicios directamente al carrito.
 */

(function () {
  'use strict';

  // Detecta si la página se abrió con Live Server o file:// y apunta al backend en :3000
  const IS_STATIC_PREVIEW =
    window.location.protocol === 'file:' ||
    ((window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') &&
      window.location.port !== '3000');
  const API_ENDPOINT = `${IS_STATIC_PREVIEW ? 'http://localhost:3000' : ''}/api/chat`;

  const chatHistory = [];
  let isOpen = false;
  let isSending = false;

  const formatMoney = (amount) =>
    `S/ ${Number(amount || 0).toLocaleString('es-PE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  // Obtiene el catálogo actual desde CNJStore
  function getCatalog() {
    if (window.CNJStore && typeof window.CNJStore.getServices === 'function') {
      return window.CNJStore.getServices(true);
    }
    return [];
  }

  function escapeHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Respaldo local en el navegador si el servidor backend no está encendido
  function buildClientFallback(message, catalog) {
    const normalized = String(message || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const tokens = normalized.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);

    const scored = catalog.map((item) => {
      const haystack = `${item.name || ''} ${item.category || ''} ${item.description || ''}`
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      let score = 0;
      tokens.forEach((t) => {
        if (haystack.includes(t)) score += 2;
      });
      return { item, score };
    });

    scored.sort((a, b) => b.score - a.score);
    const matches = scored.filter((s) => s.score > 0).slice(0, 3);
    const chosen = matches.length > 0 ? matches.map((m) => m.item) : catalog.slice(0, 3);

    return {
      reply:
        matches.length > 0
          ? 'Estos servicios de CNJ - Integridad Contable coinciden con tu consulta. Puedes agregarlos a tu carrito con un clic:'
          : 'Con gusto te ayudo a elegir el servicio ideal para tu empresa. Aquí tienes algunas opciones destacadas que puedes agregar a tu carrito:',
      recommendedServiceIds: chosen.map((s) => Number(s.id)),
      quickReplies: [
        'Declaración SUNAT mensual',
        'Planillas y PLAME',
        'Constitución de empresa',
      ],
    };
  }

  // Inyecta la interfaz flotante del chatbot en el DOM
  function injectChatbotUI() {
    if (document.getElementById('cnjChatbotRoot')) return;

    const root = document.createElement('div');
    root.id = 'cnjChatbotRoot';
    root.innerHTML = `
      <!-- Botón flotante para abrir el asesor virtual -->
      <button
        id="cnjChatToggle"
        type="button"
        aria-label="Abrir asesor virtual de servicios"
        aria-expanded="false"
        class="fixed bottom-5 right-5 z-40 flex items-center gap-2.5 rounded-full border-2 border-gold bg-navy px-4 py-3 text-sm font-semibold text-white shadow-xl transition-all duration-300 hover:scale-105 hover:bg-[#1c2938]"
      >
        <span class="relative flex h-2.5 w-2.5">
          <span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
          <span class="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400"></span>
        </span>
        <svg class="h-5 w-5 text-gold" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-4 4v-4z" />
        </svg>
        <span class="hidden sm:inline">Asesor Virtual</span>
      </button>

      <!-- Ventana del chatbot -->
      <section
        id="cnjChatWindow"
        aria-label="Asesor Virtual CNJ"
        class="fixed bottom-20 right-5 z-40 hidden w-[calc(100vw-2.5rem)] max-w-sm flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <header class="flex items-center justify-between bg-navy px-4 py-3 text-white">
          <div class="flex items-center gap-2.5">
            <img src="assets/logo3.png" alt="CNJ" class="h-8 w-8 rounded-lg bg-white/10 p-1 object-contain" />
            <div>
              <h3 class="text-sm font-bold leading-tight">Asesor Virtual CNJ</h3>
              <p class="flex items-center gap-1.5 text-[11px] text-white/75">
                <span class="h-1.5 w-1.5 rounded-full bg-emerald-400"></span>
                Especialista en servicios contables
              </p>
            </div>
          </div>
          <div class="flex items-center gap-1">
            <button
              id="cnjChatOpenCart"
              type="button"
              title="Ver carrito de servicios"
              class="rounded-lg p-1.5 text-white/80 transition hover:bg-white/10 hover:text-gold"
            >
              <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
            </button>
            <button
              id="cnjChatClose"
              type="button"
              aria-label="Cerrar asesor virtual"
              class="rounded-lg p-1.5 text-white/80 transition hover:bg-white/10 hover:text-white"
            >
              <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </header>

        <div id="cnjChatMessages" class="flex max-h-[380px] min-h-[260px] flex-col gap-3 overflow-y-auto bg-[#f6f4ef] p-4 text-sm"></div>

        <form id="cnjChatForm" class="flex items-center gap-2 border-t border-slate-200 bg-white p-3">
          <input
            id="cnjChatInput"
            type="text"
            autocomplete="off"
            placeholder="Ej: Necesito declarar ante SUNAT..."
            class="flex-1 rounded-full border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs text-slate-800 outline-none transition focus:border-gold focus:bg-white"
          />
          <button
            id="cnjChatSend"
            type="submit"
            class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold text-white transition hover:bg-gold-700 disabled:opacity-50"
            aria-label="Enviar mensaje"
          >
            <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M5 12h14M12 5l7 7-7 7" />
            </svg>
          </button>
        </form>
      </section>
    `;

    document.body.appendChild(root);

    // Eleva el botón "Volver al inicio" para evitar que se superponga con el chatbot a la derecha
    const backToTop = document.getElementById('backToTop');
    if (backToTop) {
      backToTop.classList.remove('bottom-5', 'z-50');
      backToTop.classList.add('bottom-20', 'z-30');
    }

    // Mensaje de bienvenida inicial
    appendBotMessage(
      '¡Hola! Soy el asesor virtual de CNJ - Integridad Contable. Cuéntame qué necesita tu empresa y te recomendaré los servicios ideales para adquirirlos al instante.',
      [],
      ['Declaración SUNAT', 'Constituir mi empresa', 'Planillas y PLAME', 'Ver precios']
    );

    bindEvents();
  }

  function scrollToBottom() {
    const container = document.getElementById('cnjChatMessages');
    if (container) container.scrollTop = container.scrollHeight;
  }

  function appendUserMessage(text) {
    const container = document.getElementById('cnjChatMessages');
    if (!container) return;

    const wrapper = document.createElement('div');
    wrapper.className = 'flex justify-end';
    wrapper.innerHTML = `
      <div class="max-w-[85%] rounded-2xl rounded-br-sm bg-navy px-3.5 py-2 text-xs leading-relaxed text-white shadow-sm">
        ${escapeHtml(text)}
      </div>
    `;
    container.appendChild(wrapper);
    scrollToBottom();
  }

  function appendTypingIndicator() {
    const container = document.getElementById('cnjChatMessages');
    if (!container) return null;

    const el = document.createElement('div');
    el.id = 'cnjChatTyping';
    el.className = 'flex justify-start';
    el.innerHTML = `
      <div class="rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-500 shadow-sm">
        Analizando servicios disponibles...
      </div>
    `;
    container.appendChild(el);
    scrollToBottom();
    return el;
  }

  function appendBotMessage(text, recommendedIds, quickReplies) {
    const container = document.getElementById('cnjChatMessages');
    if (!container) return;

    const catalog = getCatalog();
    const recommendedServices = (recommendedIds || [])
      .map((id) => catalog.find((s) => Number(s.id) === Number(id)))
      .filter(Boolean);

    const wrapper = document.createElement('div');
    wrapper.className = 'flex flex-col items-start gap-2';

    let cardsHtml = '';
    if (recommendedServices.length > 0) {
      cardsHtml = `
        <div class="flex w-full flex-col gap-2">
          ${recommendedServices
            .map((svc) => {
              const pricing =
                window.CNJStore && typeof window.CNJStore.getEffectiveServicePricing === 'function'
                  ? window.CNJStore.getEffectiveServicePricing(svc)
                  : {
                      basePrice: Number(svc.price || 0),
                      finalPrice:
                        Math.round(
                          Number(svc.price || 0) *
                            (1 - Math.min(100, Math.max(0, Number(svc.discountPercent || 0))) / 100) *
                            100
                        ) / 100,
                      discountPercent: Math.min(100, Math.max(0, Number(svc.discountPercent || 0))),
                    };
              const basePrice = pricing.basePrice;
              const discount = pricing.discountPercent;
              const finalPrice = pricing.finalPrice;
              return `
                <article class="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <span class="inline-block rounded-full bg-gold/15 px-2 py-0.5 text-[10px] font-semibold text-gold-700">${escapeHtml(svc.category)}</span>
                      <h4 class="mt-1 text-xs font-bold text-navy">${escapeHtml(svc.name)}</h4>
                    </div>
                    <div class="shrink-0 text-right">
                      <span class="block text-xs font-bold text-navy">${formatMoney(finalPrice)}</span>
                      <span class="text-[10px] text-slate-400">/${escapeHtml(svc.unit || 'mes')}</span>
                    </div>
                  </div>
                  <div class="mt-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      data-bot-add-service="${svc.id}"
                      class="flex-1 rounded-full bg-gold px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-gold-700"
                    >
                      + Agregar al carrito
                    </button>
                    <button
                      type="button"
                      data-bot-buy-service="${svc.id}"
                      class="rounded-full border border-navy px-3 py-1.5 text-[11px] font-semibold text-navy transition hover:bg-navy hover:text-white"
                    >
                      Adquirir ahora
                    </button>
                  </div>
                </article>
              `;
            })
            .join('')}
        </div>
      `;
    }

    let chipsHtml = '';
    if (Array.isArray(quickReplies) && quickReplies.length > 0) {
      chipsHtml = `
        <div class="flex flex-wrap gap-1.5">
          ${quickReplies
            .map(
              (chip) => `
                <button
                  type="button"
                  data-bot-quick-reply="${escapeHtml(chip)}"
                  class="rounded-full border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-navy transition hover:border-gold hover:text-gold-700"
                >
                  ${escapeHtml(chip)}
                </button>
              `
            )
            .join('')}
        </div>
      `;
    }

    wrapper.innerHTML = `
      <div class="max-w-[90%] rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-3.5 py-2.5 text-xs leading-relaxed text-slate-700 shadow-sm">
        ${escapeHtml(text)}
      </div>
      ${cardsHtml}
      ${chipsHtml}
    `;

    container.appendChild(wrapper);
    scrollToBottom();
  }

  async function sendMessage(rawText) {
    const message = String(rawText || '').trim();
    if (!message || isSending) return;

    isSending = true;
    const input = document.getElementById('cnjChatInput');
    const sendBtn = document.getElementById('cnjChatSend');
    if (input) input.value = '';
    if (sendBtn) sendBtn.disabled = true;

    appendUserMessage(message);
    const typingEl = appendTypingIndicator();
    const catalog = getCatalog();

    try {
      const response = await fetch(API_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          history: chatHistory,
          catalog: catalog.map((s) => {
            const pricing =
              window.CNJStore && typeof window.CNJStore.getEffectiveServicePricing === 'function'
                ? window.CNJStore.getEffectiveServicePricing(s)
                : { basePrice: s.price, discountPercent: s.discountPercent || 0 };
            return {
              id: s.id,
              name: s.name,
              category: s.category,
              price: pricing.basePrice,
              discountPercent: pricing.discountPercent,
              unit: s.unit || 'mes',
              description: s.description || '',
            };
          }),
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();
      if (typingEl) typingEl.remove();

      const replyText = data.reply || 'Aquí tienes los servicios recomendados para tu consulta.';
      chatHistory.push({ role: 'user', text: message });
      chatHistory.push({ role: 'model', text: replyText });

      appendBotMessage(replyText, data.recommendedServiceIds || [], data.quickReplies || []);
    } catch (err) {
      if (typingEl) typingEl.remove();
      const fallback = buildClientFallback(message, catalog);
      chatHistory.push({ role: 'user', text: message });
      chatHistory.push({ role: 'model', text: fallback.reply });
      appendBotMessage(fallback.reply, fallback.recommendedServiceIds, fallback.quickReplies);
    } finally {
      isSending = false;
      if (sendBtn) sendBtn.disabled = false;
      if (input) input.focus();
    }
  }

  function setOpenState(nextOpen) {
    isOpen = Boolean(nextOpen);
    const win = document.getElementById('cnjChatWindow');
    const toggle = document.getElementById('cnjChatToggle');
    if (win) {
      win.classList.toggle('hidden', !isOpen);
      win.classList.toggle('flex', isOpen);
    }
    if (toggle) {
      toggle.setAttribute('aria-expanded', String(isOpen));
    }
    if (isOpen) {
      const input = document.getElementById('cnjChatInput');
      if (input) setTimeout(() => input.focus(), 50);
    }
  }

  // Oculta suavemente el botón del chatbot cuando el carrito lateral está abierto
  function setHiddenByCart(isCartOpen) {
    const toggle = document.getElementById('cnjChatToggle');
    if (isCartOpen && isOpen) {
      setOpenState(false);
    }
    if (toggle) {
      toggle.classList.toggle('opacity-0', isCartOpen);
      toggle.classList.toggle('translate-x-6', isCartOpen);
      toggle.classList.toggle('pointer-events-none', isCartOpen);
      toggle.setAttribute('aria-hidden', String(isCartOpen));
      toggle.tabIndex = isCartOpen ? -1 : 0;
    }
  }

  function bindEvents() {
    const toggleBtn = document.getElementById('cnjChatToggle');
    const closeBtn = document.getElementById('cnjChatClose');
    const openCartBtn = document.getElementById('cnjChatOpenCart');
    const form = document.getElementById('cnjChatForm');
    const messagesContainer = document.getElementById('cnjChatMessages');

    window.addEventListener('cnj:cart-toggle', (e) => {
      setHiddenByCart(Boolean(e.detail && e.detail.open));
    });

    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => setOpenState(!isOpen));
    }
    if (closeBtn) {
      closeBtn.addEventListener('click', () => setOpenState(false));
    }
    if (openCartBtn) {
      openCartBtn.addEventListener('click', () => {
        if (window.CNJCart && typeof window.CNJCart.openDrawer === 'function') {
          window.CNJCart.openDrawer();
        }
      });
    }
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = document.getElementById('cnjChatInput');
        if (input) sendMessage(input.value);
      });
    }

    if (messagesContainer) {
      messagesContainer.addEventListener('click', (e) => {
        const quickBtn = e.target.closest('[data-bot-quick-reply]');
        if (quickBtn) {
          sendMessage(quickBtn.dataset.botQuickReply);
          return;
        }

        const addBtn = e.target.closest('[data-bot-add-service]');
        if (addBtn) {
          const serviceId = Number(addBtn.dataset.botAddService);
          if (window.CNJCart && typeof window.CNJCart.addItem === 'function') {
            window.CNJCart.addItem(serviceId);
            const originalText = addBtn.textContent;
            addBtn.textContent = '✓ Agregado';
            setTimeout(() => {
              addBtn.textContent = originalText;
            }, 1200);
          }
          return;
        }

        const buyBtn = e.target.closest('[data-bot-buy-service]');
        if (buyBtn) {
          const serviceId = Number(buyBtn.dataset.botBuyService);
          if (window.CNJCart && typeof window.CNJCart.addItem === 'function') {
            window.CNJCart.addItem(serviceId);
            if (typeof window.CNJCart.openDrawer === 'function') {
              window.CNJCart.openDrawer();
            }
          }
        }
      });
    }
  }

  document.addEventListener('DOMContentLoaded', injectChatbotUI);
})();
