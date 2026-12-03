/**
 * Controlador del Panel Administrativo de CNJ - Integridad Contable.
 * Gestiona: Dashboard, CRUD de Servicios, Clientes, Solicitudes, Promociones,
 * Comprobantes de pago, Gastos y Módulo de Reportes Estadísticos con Chart.js.
 */

(function () {
  'use strict';

  // Tipografía global de los gráficos (ejes, leyendas y etiquetas) para que se lean mejor
  if (window.Chart) {
    Chart.defaults.font.family = 'Inter, ui-sans-serif, system-ui, sans-serif';
    Chart.defaults.font.size = 12;
    Chart.defaults.color = '#475569';
  }

  const session = window.CNJStore ? CNJStore.requireAdmin('admin-login.html') : null;
  if (!session) return;

  const contentEl = document.getElementById('adminContent');
  const titleEl = document.getElementById('adminSectionTitle');
  const kickerEl = document.getElementById('adminSectionKicker');
  const subtitleEl = document.getElementById('adminSectionSubtitle');
  const headerActionsEl = document.getElementById('adminHeaderActions');
  const userLabelEl = document.getElementById('adminUserLabel');
  const sidebarUserName = document.getElementById('sidebarUserName');
  const headerDateEl = document.getElementById('headerCurrentDate');
  const shellEl = document.getElementById('adminShell');
  const sidebarEl = document.getElementById('adminSidebar');
  const sidebarToggleBtn = document.getElementById('sidebarToggle');
  const sidebarCollapseBtn = document.getElementById('sidebarCollapseBtn');
  const sidebarBackdrop = document.getElementById('sidebarBackdrop');
  const notifBtn = document.getElementById('notifBtn');
  const notifMenu = document.getElementById('notifMenu');
  const notifBadge = document.getElementById('notifBadge');
  const notifList = document.getElementById('notifList');
  const modalEl = document.getElementById('adminModal');
  const modalTitleEl = document.getElementById('adminModalTitle');
  const modalBodyEl = document.getElementById('adminModalBody');

  if (userLabelEl) userLabelEl.textContent = session.fullName;
  if (sidebarUserName) sidebarUserName.textContent = session.fullName;
  if (headerDateEl) {
    headerDateEl.textContent = new Date().toLocaleDateString('es-PE', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
  }

  function getGreeting() {
    const h = new Date().getHours();
    if (h < 12) return 'Buenos días';
    if (h < 19) return 'Buenas tardes';
    return 'Buenas noches';
  }

  function renderNotifications() {
    if (!notifList || !notifBadge) return;
    const pendingReqs = CNJStore.getRequests().filter((r) => r.status === 'Pendiente');
    const pendingRecs = CNJStore.getReceipts().filter((r) => r.status === 'Pendiente de validación');
    const total = pendingReqs.length + pendingRecs.length;

    if (total > 0) {
      notifBadge.textContent = total > 99 ? '99+' : String(total);
      notifBadge.classList.remove('hidden');
    } else {
      notifBadge.classList.add('hidden');
    }

    const items = [
      ...pendingReqs.map((r) => ({
        title: `Solicitud pendiente: ${r.referenceCode}`,
        msg: `${(r.items || []).map((i) => i.name).join(', ')}`,
        date: r.createdAt,
        target: 'requests',
      })),
      ...pendingRecs.map((c) => ({
        title: `Comprobante por validar (${c.referenceCode})`,
        msg: `Importe: ${formatMoney(c.amount)}`,
        date: c.paymentDate,
        target: 'receipts',
      })),
    ];

    if (!items.length) {
      notifList.innerHTML = '<p class="px-3 py-6 text-center text-sm text-muted">No hay notificaciones pendientes.</p>';
      return;
    }

    notifList.innerHTML = items
      .map(
        (n) => `
        <button type="button" data-notif-target="${n.target}" class="block w-full border-b border-line bg-slate-50 px-3 py-2.5 text-left last:border-b-0 hover:bg-slate-100">
          <p class="text-sm font-semibold text-navy">${n.title}</p>
          <p class="mt-0.5 truncate text-xs text-slate-600">${n.msg}</p>
          <p class="mt-1 text-[11px] text-muted">${n.date}</p>
        </button>
      `
      )
      .join('');

    notifList.querySelectorAll('[data-notif-target]').forEach((b) =>
      b.addEventListener('click', () => {
        notifMenu.classList.add('hidden');
        navigate(b.dataset.notifTarget);
      })
    );
  }

  if (notifBtn && notifMenu) {
    notifBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      renderNotifications();
      notifMenu.classList.toggle('hidden');
    });
    document.addEventListener('click', (e) => {
      if (!notifMenu.classList.contains('hidden') && !e.target.closest('#notifWrap')) {
        notifMenu.classList.add('hidden');
      }
    });
  }

  // Grupos colapsables del menú lateral
  document.querySelectorAll('[data-group-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.groupToggle;
      const box = document.querySelector(`[data-group-items="${key}"]`);
      const icon = btn.querySelector('svg');
      if (!box) return;
      const hidden = box.classList.toggle('hidden');
      btn.setAttribute('aria-expanded', String(!hidden));
      if (icon) icon.classList.toggle('-rotate-90', hidden);
    });
  });

  function getStatusBadge(status) {
    const map = {
      Pendiente: 'bg-warn-soft text-warn',
      'En revisión': 'bg-info-soft text-info',
      'En atención': 'bg-info-soft text-info',
      'Cotización enviada': 'bg-slate-100 text-navy',
      Contratado: 'bg-ok-soft text-ok',
      Rechazado: 'bg-danger-soft text-danger',
      Cancelado: 'bg-slate-100 text-muted',
      'Pendiente de validación': 'bg-warn-soft text-warn',
      Validado: 'bg-ok-soft text-ok',
      Observado: 'bg-info-soft text-info',
    };
    const cls = map[status] || 'bg-slate-100 text-muted';
    return `<span class="inline-block rounded-md px-2 py-0.5 text-xs font-medium ${cls}">${status}</span>`;
  }

  let currentSection = 'dashboard';
  let activeCharts = [];

  const REQUEST_STATUSES = [
    'Pendiente',
    'En revisión',
    'En atención',
    'Cotización enviada',
    'Contratado',
    'Rechazado',
    'Cancelado',
  ];

  const RECEIPT_STATUSES = ['Pendiente de validación', 'Validado', 'Observado', 'Rechazado'];

  const formatMoney = (v) =>
    `S/ ${Number(v || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  // Estado y utilidades de paginación reutilizable para todos los CRUDs
  const paginationState = {
    services: { page: 1, pageSize: 10 },
    clients: { page: 1, pageSize: 10 },
    requests: { page: 1, pageSize: 10 },
    promotions: { page: 1, pageSize: 6 },
    receipts: { page: 1, pageSize: 10 },
    expenses: { page: 1, pageSize: 10 },
  };

  function paginate(items, key) {
    const st = paginationState[key] || { page: 1, pageSize: 5 };
    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / st.pageSize));
    if (st.page > totalPages) st.page = totalPages;
    if (st.page < 1) st.page = 1;
    const startIdx = (st.page - 1) * st.pageSize;
    const slice = items.slice(startIdx, startIdx + st.pageSize);
    return {
      slice,
      page: st.page,
      pageSize: st.pageSize,
      total,
      totalPages,
      start: total === 0 ? 0 : startIdx + 1,
      end: Math.min(total, startIdx + st.pageSize),
    };
  }

  function renderPaginationBar(meta, key) {
    const sizes = key === 'promotions' ? [4, 8, 12] : [5, 10, 20];
    return `
      <div class="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-white px-4 py-3 text-xs text-muted">
        <div class="flex items-center gap-2">
          <span>Mostrando <strong class="font-semibold text-navy">${meta.start}–${meta.end}</strong> de <strong class="font-semibold text-navy">${meta.total}</strong> registros</span>
          <select data-page-size="${key}" class="rounded-md border border-line bg-white px-2 py-1 text-xs text-navy outline-none focus:border-slate-400">
            ${sizes.map((sz) => `<option value="${sz}" ${meta.pageSize === sz ? 'selected' : ''}>${sz} / pág.</option>`).join('')}
          </select>
        </div>
        <div class="flex items-center gap-1.5">
          <button type="button" data-page-prev="${key}" ${meta.page <= 1 ? 'disabled' : ''} class="rounded-lg border border-line bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-surface disabled:cursor-not-allowed disabled:opacity-45">Anterior</button>
          <span class="px-2 font-medium text-navy">Página ${meta.page} de ${meta.totalPages}</span>
          <button type="button" data-page-next="${key}" ${meta.page >= meta.totalPages ? 'disabled' : ''} class="rounded-lg border border-line bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-surface disabled:cursor-not-allowed disabled:opacity-45">Siguiente</button>
        </div>
      </div>
    `;
  }

  function bindPagination(key, rerender) {
    const prev = contentEl.querySelector(`[data-page-prev="${key}"]`);
    const next = contentEl.querySelector(`[data-page-next="${key}"]`);
    const sizeSel = contentEl.querySelector(`[data-page-size="${key}"]`);
    if (prev) {
      prev.addEventListener('click', () => {
        paginationState[key].page = Math.max(1, paginationState[key].page - 1);
        rerender();
      });
    }
    if (next) {
      next.addEventListener('click', () => {
        paginationState[key].page += 1;
        rerender();
      });
    }
    if (sizeSel) {
      sizeSel.addEventListener('change', (e) => {
        paginationState[key].pageSize = Number(e.target.value);
        paginationState[key].page = 1;
        rerender();
      });
    }
  }

  function destroyCharts() {
    activeCharts.forEach((c) => {
      try {
        c.destroy();
      } catch (e) {}
    });
    activeCharts = [];
  }

  function openModal(title, html) {
    modalTitleEl.textContent = title;
    modalBodyEl.innerHTML = html;
    modalEl.classList.remove('hidden');
    modalEl.classList.add('grid');
  }

  function closeModal() {
    modalEl.classList.add('hidden');
    modalEl.classList.remove('grid');
    modalBodyEl.innerHTML = '';
  }

  // El modal solo se cierra mediante sus botones internos (no al hacer clic fuera)
  document.getElementById('adminModalClose').addEventListener('click', closeModal);

  document.getElementById('logoutBtn').addEventListener('click', () => {
    CNJStore.logout();
    window.location.href = 'admin-login.html';
  });

  let desktopSidebarHidden = false;

  function closeSidebarMobile() {
    if (!window.matchMedia('(min-width: 1024px)').matches) {
      sidebarEl.classList.add('-translate-x-full');
      if (sidebarBackdrop) sidebarBackdrop.classList.add('hidden');
    }
  }

  if (sidebarCollapseBtn) {
    sidebarCollapseBtn.addEventListener('click', () => {
      if (window.matchMedia('(min-width: 1024px)').matches) {
        desktopSidebarHidden = true;
        sidebarEl.classList.add('lg:hidden');
        shellEl.classList.remove('lg:pl-60');
        sidebarToggleBtn.classList.remove('lg:hidden');
      } else {
        closeSidebarMobile();
      }
    });
  }

  if (sidebarToggleBtn) {
    sidebarToggleBtn.addEventListener('click', () => {
      if (window.matchMedia('(min-width: 1024px)').matches) {
        desktopSidebarHidden = false;
        sidebarEl.classList.remove('lg:hidden');
        shellEl.classList.add('lg:pl-60');
        sidebarToggleBtn.classList.add('lg:hidden');
      } else {
        const isHidden = sidebarEl.classList.toggle('-translate-x-full');
        if (sidebarBackdrop) sidebarBackdrop.classList.toggle('hidden', isHidden);
      }
    });
  }

  if (sidebarBackdrop) sidebarBackdrop.addEventListener('click', closeSidebarMobile);

  const globalSearchForm = document.getElementById('globalSearchForm');
  if (globalSearchForm) {
    globalSearchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = (document.getElementById('globalSearchInput')?.value || '').trim();
      navigate('services');
      renderServices(q);
    });
  }

  // Navegación lateral
  const navButtons = document.querySelectorAll('.admin-nav-btn');
  function navigate(section) {
    currentSection = section;
    destroyCharts();
    navButtons.forEach((btn) => {
      const active = btn.dataset.section === section;
      btn.className = active
        ? 'admin-nav-btn flex w-full items-center gap-2.5 rounded-lg bg-primary px-3 py-2 text-left text-sm font-medium text-white transition'
        : 'admin-nav-btn flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-600 transition hover:bg-slate-100 hover:text-navy';
    });
    closeSidebarMobile();
    renderNotifications();

    const meta = {
      dashboard: {
        kicker: 'Dashboard',
        title: `${getGreeting()}, ${session.fullName.split(' ')[0]}`,
        subtitle: `${new Date().toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' })} · Administrador`,
      },
      services: { kicker: 'Operaciones', title: 'Servicios contables', subtitle: 'Administra el catálogo público, modalidades de precio y disponibilidad.' },
      clients: { kicker: 'Operaciones', title: 'Clientes', subtitle: 'Directorio de clientes e historial de solicitudes contratadas.' },
      requests: { kicker: 'Operaciones', title: 'Solicitudes', subtitle: 'Bandeja de cotizaciones y contrataciones enviadas desde el sitio web.' },
      promotions: { kicker: 'Operaciones', title: 'Promociones', subtitle: 'Campañas con vigencia por fechas. Gestión interna, no se aplican en el carrito público.' },
      receipts: { kicker: 'Finanzas', title: 'Comprobantes de pago', subtitle: 'Validación de constancias adjuntadas y control de ingresos.' },
      expenses: { kicker: 'Finanzas', title: 'Gastos operativos', subtitle: 'Registro mensual de egresos del estudio contable.' },
      reports: { kicker: 'Finanzas', title: 'Reportes estadísticos', subtitle: 'Indicadores de ventas, gastos y ranking de servicios contratados.' },
    };
    const info = meta[section] || { kicker: 'Panel', title: 'Administración', subtitle: '' };
    if (kickerEl) kickerEl.textContent = info.kicker;
    titleEl.textContent = info.title;
    if (subtitleEl) subtitleEl.textContent = info.subtitle;
    if (headerActionsEl) {
      if (section === 'dashboard') {
        const hora = new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
        headerActionsEl.innerHTML = `
          <div class="rounded-xl border border-line bg-white px-4 py-2.5 text-right">
            <p class="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">Hora Lima</p>
            <p class="text-xl font-bold tabular-nums text-navy">${hora}</p>
          </div>
        `;
      } else {
        headerActionsEl.innerHTML = '';
      }
    }

    const renderers = {
      dashboard: renderDashboard,
      services: renderServices,
      clients: renderClients,
      requests: renderRequests,
      promotions: renderPromotions,
      receipts: renderReceipts,
      expenses: renderExpenses,
      reports: renderReports,
    };
    if (renderers[section]) renderers[section]();
  }

  navButtons.forEach((btn) => btn.addEventListener('click', () => navigate(btn.dataset.section)));

  // =========================================================================
  // 1. DASHBOARD
  // =========================================================================
  function renderDashboard() {
    const services = CNJStore.getServices(false);
    const activeServices = services.filter((s) => s.isActive);
    const clients = CNJStore.getClients();
    const requests = CNJStore.getRequests();
    const pendingReqs = requests.filter((r) => r.status === 'Pendiente');
    const contractedReqs = requests.filter((r) => r.status === 'Contratado');
    const validReceipts = CNJStore.getReceipts().filter((r) => r.status === 'Validado');
    const totalRevenue = validReceipts.reduce((sum, r) => sum + Number(r.amount || 0), 0);
    const activePromos = CNJStore.getPromotions(true);

    const pendingReceipts = CNJStore.getReceipts().filter((r) => r.status === 'Pendiente de validación');
    const rejectedReqs = requests.filter((r) => r.status === 'Rechazado' || r.status === 'Cancelado');
    const inProgressReqs = requests.filter((r) => ['En revisión', 'En atención', 'Cotización enviada'].includes(r.status));
    const totalExpenses = CNJStore.getExpenses().reduce((s, e) => s + Number(e.amount || 0), 0);

    contentEl.innerHTML = `
      <!-- KPIs horizontales exactos a Inicio.jsx -->
      <div class="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button type="button" data-go="requests" class="flex items-start gap-3 rounded-xl border border-line bg-white px-4 py-3.5 text-left shadow-sm transition hover:border-slate-300">
          <div class="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-warn-soft text-warn">
            <svg class="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"/></svg>
          </div>
          <div class="min-w-0">
            <p class="text-xl font-bold tabular-nums text-navy">${pendingReqs.length}</p>
            <p class="mt-0.5 text-sm font-medium text-navy">Solicitudes</p>
            <p class="text-xs text-muted">Pendientes por atender</p>
          </div>
        </button>

        <button type="button" data-go="receipts" class="flex items-start gap-3 rounded-xl border border-line bg-white px-4 py-3.5 text-left shadow-sm transition hover:border-slate-300">
          <div class="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-info-soft text-info">
            <svg class="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
          </div>
          <div class="min-w-0">
            <p class="text-xl font-bold tabular-nums text-navy">${pendingReceipts.length}</p>
            <p class="mt-0.5 text-sm font-medium text-navy">Comprobantes</p>
            <p class="text-xs text-muted">Por validar</p>
          </div>
        </button>

        <button type="button" data-go="clients" class="flex items-start gap-3 rounded-xl border border-line bg-white px-4 py-3.5 text-left shadow-sm transition hover:border-slate-300">
          <div class="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-violet-50 text-violet-700">
            <svg class="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M15 7a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
          </div>
          <div class="min-w-0">
            <p class="text-xl font-bold tabular-nums text-navy">${clients.length}</p>
            <p class="mt-0.5 text-sm font-medium text-navy">Clientes</p>
            <p class="text-xs text-muted">Directorio activo</p>
          </div>
        </button>

        <button type="button" data-go="reports" class="flex items-start gap-3 rounded-xl border border-line bg-white px-4 py-3.5 text-left shadow-sm transition hover:border-slate-300">
          <div class="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-ok-soft text-ok">
            <svg class="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8V7m0 10v1"/></svg>
          </div>
          <div class="min-w-0">
            <p class="truncate text-base font-bold tabular-nums text-navy">${formatMoney(totalRevenue)}</p>
            <p class="mt-0.5 text-sm font-medium text-navy">Ingresos</p>
            <p class="text-xs text-muted">${contractedReqs.length} contrataciones</p>
          </div>
        </button>
      </div>

      <!-- Gráficos estilo ChartCard (grid 12 columnas) -->
      <div class="mb-5 grid gap-4 lg:grid-cols-12">
        <section class="overflow-hidden rounded-xl border border-line bg-white shadow-sm lg:col-span-4">
          <div class="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div class="min-w-0">
              <h3 class="text-sm font-semibold text-navy">Estado de solicitudes</h3>
              <p class="mt-0.5 text-xs text-muted">Distribución por resultado</p>
            </div>
            <button type="button" data-go="requests" class="text-xs font-medium text-navy hover:underline">Ver</button>
          </div>
          <div class="relative h-56 px-3 pb-4 pt-3 sm:px-5">
            <canvas id="dashDonutChart"></canvas>
          </div>
        </section>

        <section class="overflow-hidden rounded-xl border border-line bg-white shadow-sm lg:col-span-4">
          <div class="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div class="min-w-0">
              <h3 class="text-sm font-semibold text-navy">Resumen operativo</h3>
              <p class="mt-0.5 text-xs text-muted">Servicios, clientes y promociones</p>
            </div>
            <button type="button" data-go="services" class="text-xs font-medium text-navy hover:underline">Ver</button>
          </div>
          <div class="divide-y divide-line px-5 py-2 text-sm">
            <div class="flex items-center justify-between py-3"><span class="text-muted">Servicios disponibles</span><strong class="font-semibold text-navy">${activeServices.length} / ${services.length}</strong></div>
            <div class="flex items-center justify-between py-3"><span class="text-muted">Promociones activas</span><strong class="font-semibold text-navy">${activePromos.length}</strong></div>
            <div class="flex items-center justify-between py-3"><span class="text-muted">Solicitudes en proceso</span><strong class="font-semibold text-info">${inProgressReqs.length}</strong></div>
            <div class="flex items-center justify-between py-3"><span class="text-muted">Gastos registrados</span><strong class="font-semibold text-danger">${formatMoney(totalExpenses)}</strong></div>
          </div>
        </section>

        <section class="overflow-hidden rounded-xl border border-line bg-white shadow-sm lg:col-span-4">
          <div class="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div class="min-w-0">
              <h3 class="text-sm font-semibold text-navy">Balance financiero</h3>
              <p class="mt-0.5 text-xs text-muted">Ingresos validados vs. gastos</p>
            </div>
            <button type="button" data-go="reports" class="text-xs font-medium text-navy hover:underline">Ir a reportes</button>
          </div>
          <div class="relative h-56 px-3 pb-4 pt-3 sm:px-5">
            <canvas id="dashFinanceChart"></canvas>
          </div>
        </section>

        <section class="overflow-hidden rounded-xl border border-line bg-white shadow-sm lg:col-span-12">
          <div class="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div class="min-w-0">
              <h3 class="text-sm font-semibold text-navy">Solicitudes por estado</h3>
              <p class="mt-0.5 text-xs text-muted">Seguimiento completo del flujo comercial</p>
            </div>
            <button type="button" data-go="requests" class="text-xs font-medium text-navy hover:underline">Ir a solicitudes</button>
          </div>
          <div class="relative h-56 px-3 pb-4 pt-3 sm:px-5">
            <canvas id="dashStatusChart"></canvas>
          </div>
        </section>
      </div>
    `;

    contentEl.querySelectorAll('[data-go]').forEach((el) =>
      el.addEventListener('click', () => navigate(el.dataset.go))
    );

    activeCharts.push(
      new Chart(document.getElementById('dashDonutChart'), {
        type: 'doughnut',
        data: {
          labels: ['Pendientes', 'Contratados', 'Rechazados'],
          datasets: [
            {
              data: [pendingReqs.length, contractedReqs.length, rejectedReqs.length],
              backgroundColor: ['#b45309', '#047857', '#dc2626'],
              borderColor: '#ffffff',
              borderWidth: 2,
            },
          ],
        },
        options: {
          // La altura la controla el contenedor (h-56), no la proporción automática
          responsive: true,
          maintainAspectRatio: false,
          cutout: '66%',
          plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, font: { size: 12 } } } },
        },
      })
    );

    activeCharts.push(
      new Chart(document.getElementById('dashFinanceChart'), {
        type: 'bar',
        data: {
          labels: ['Ingresos', 'Gastos'],
          datasets: [
            {
              label: 'S/',
              data: [totalRevenue, totalExpenses],
              backgroundColor: ['#047857', '#0f172a'],
              borderRadius: 6,
              maxBarSize: 42,
            },
          ],
        },
        options: {
          // La altura la controla el contenedor (h-56), no la proporción automática
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { grid: { display: false } },
            y: { grid: { color: '#e2e8f0' }, border: { display: false } },
          },
        },
      })
    );

    const statusCounts = REQUEST_STATUSES.map((st) => requests.filter((r) => r.status === st).length);
    activeCharts.push(
      new Chart(document.getElementById('dashStatusChart'), {
        type: 'bar',
        data: {
          labels: REQUEST_STATUSES,
          datasets: [{ label: 'Solicitudes', data: statusCounts, backgroundColor: '#0369a1', borderRadius: 6, maxBarSize: 32 }],
        },
        options: {
          // La altura la controla el contenedor (h-56), no la proporción automática
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { grid: { display: false } },
            y: { beginAtZero: true, ticks: { stepSize: 1 }, grid: { color: '#e2e8f0' }, border: { display: false } },
          },
        },
      })
    );
  }

  // =========================================================================
  // 2. GESTIÓN DE SERVICIOS (CRUD + BAJA LÓGICA)
  // =========================================================================
  function renderServices(searchQuery) {
    const q = String(searchQuery || '').toLowerCase();
    const filtered = CNJStore.getServices(false).filter(
      (s) => !q || s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q)
    );
    const meta = paginate(filtered, 'services');

    contentEl.innerHTML = `
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <input type="search" id="svcSearch" value="${searchQuery || ''}" placeholder="Buscar servicio o categoría..." class="w-full max-w-xs rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-slate-400">
        <button type="button" id="btnNewService" class="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-hover">+ Nuevo servicio</button>
      </div>
      <div class="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
        <div class="overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th class="px-4 py-3">Servicio</th>
                <th class="px-4 py-3">Categoría</th>
                <th class="px-4 py-3">Modalidad / Precio</th>
                <th class="px-4 py-3">Estado</th>
                <th class="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-line">
              ${
                meta.slice.length
                  ? meta.slice
                      .map(
                        (s) => `
                  <tr class="hover:bg-slate-50/70">
                    <td class="px-4 py-3 font-medium text-navy">${s.name}</td>
                    <td class="px-4 py-3 text-slate-600">${s.category}</td>
                    <td class="px-4 py-3">${
                      s.pricingMode === 'FIXED'
                        ? Number(s.discountPercent || 0) > 0
                          ? `<div class="flex flex-wrap items-center gap-1.5">
                              <span class="text-xs text-muted line-through">${formatMoney(s.price)}</span>
                              <span class="font-semibold text-navy">${formatMoney(Number(s.price || 0) * (1 - Number(s.discountPercent) / 100))} / ${s.unit || 'mes'}</span>
                              <span class="rounded-md bg-ok-soft px-1.5 py-0.5 text-[11px] font-semibold text-ok">-${Number(s.discountPercent)}%</span>
                            </div>`
                          : `${formatMoney(s.price)} / ${s.unit || 'mes'}`
                        : '<span class="rounded-md bg-warn-soft px-2 py-0.5 text-xs font-medium text-warn">Cotización</span>'
                    }</td>
                    <td class="px-4 py-3">
                      <span class="inline-block rounded-md px-2 py-0.5 text-xs font-medium ${s.isActive ? 'bg-ok-soft text-ok' : 'bg-slate-100 text-muted'}">${s.isActive ? 'Activo' : 'Inactivo'}</span>
                    </td>
                    <td class="px-4 py-3 text-right space-x-2">
                      <button type="button" data-edit-svc="${s.id}" class="text-xs font-medium text-navy hover:underline">Editar</button>
                      <button type="button" data-toggle-svc="${s.id}" class="text-xs font-medium ${s.isActive ? 'text-danger hover:underline' : 'text-ok hover:underline'}">${s.isActive ? 'Dar de baja' : 'Reactivar'}</button>
                    </td>
                  </tr>
                `
                      )
                      .join('')
                  : '<tr><td colspan="5" class="px-4 py-8 text-center text-sm text-muted">No se encontraron servicios.</td></tr>'
              }
            </tbody>
          </table>
        </div>
        ${renderPaginationBar(meta, 'services')}
      </div>
    `;

    bindPagination('services', () => renderServices(searchQuery));
    document.getElementById('svcSearch').addEventListener('input', (e) => {
      const { value, selectionStart, selectionEnd } = e.target;
      paginationState.services.page = 1;
      renderServices(value);
      // Restaura el foco y la posición del cursor tras volver a renderizar la tabla
      const input = document.getElementById('svcSearch');
      if (input) {
        input.focus();
        input.setSelectionRange(selectionStart ?? value.length, selectionEnd ?? value.length);
      }
    });
    document.getElementById('btnNewService').addEventListener('click', () => openServiceForm(null));
    contentEl.querySelectorAll('[data-edit-svc]').forEach((b) =>
      b.addEventListener('click', () => {
        const svc = CNJStore.getServices(false).find((s) => s.id === Number(b.dataset.editSvc));
        if (svc) openServiceForm(svc);
      })
    );
    contentEl.querySelectorAll('[data-toggle-svc]').forEach((b) =>
      b.addEventListener('click', () => {
        CNJStore.toggleServiceStatus(b.dataset.toggleSvc);
        renderServices(searchQuery);
      })
    );
  }

  function openServiceForm(svc) {
    openModal(
      svc ? 'Editar servicio' : 'Registrar nuevo servicio',
      `
      <form id="serviceForm" class="space-y-4 text-sm">
        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label class="mb-1 block text-xs font-semibold text-navy">Nombre *</label>
            <input type="text" id="fSvcName" required value="${svc ? svc.name : ''}" class="w-full rounded-lg border border-slate-300 px-3 py-2">
          </div>
          <div>
            <label class="mb-1 block text-xs font-semibold text-navy">Categoría *</label>
            <input type="text" id="fSvcCat" required value="${svc ? svc.category : 'Tributario'}" class="w-full rounded-lg border border-slate-300 px-3 py-2">
          </div>
          <div>
            <label class="mb-1 block text-xs font-semibold text-navy">Modalidad de precio *</label>
            <select id="fSvcMode" class="w-full rounded-lg border border-slate-300 px-3 py-2">
              <option value="FIXED" ${!svc || svc.pricingMode === 'FIXED' ? 'selected' : ''}>Precio fijo</option>
              <option value="QUOTE" ${svc && svc.pricingMode === 'QUOTE' ? 'selected' : ''}>Cotización personalizada</option>
            </select>
          </div>
          <div>
            <label class="mb-1 block text-xs font-semibold text-navy">Precio (S/)</label>
            <input type="number" id="fSvcPrice" min="0" step="0.01" value="${svc && svc.price != null ? svc.price : ''}" class="w-full rounded-lg border border-slate-300 px-3 py-2">
          </div>
          <div>
            <label class="mb-1 block text-xs font-semibold text-navy">Descuento (%)</label>
            <input type="number" id="fSvcDiscount" min="0" max="100" step="1" value="${svc && svc.discountPercent ? svc.discountPercent : 0}" class="w-full rounded-lg border border-slate-300 px-3 py-2">
            <p id="fSvcFinalPreview" class="mt-1 text-[11px] text-muted"></p>
          </div>
          <div>
            <label class="mb-1 block text-xs font-semibold text-navy">Unidad (mes, único, etc.)</label>
            <input type="text" id="fSvcUnit" value="${svc ? svc.unit || 'mes' : 'mes'}" class="w-full rounded-lg border border-slate-300 px-3 py-2">
          </div>
          <div class="sm:col-span-2">
            <label class="mb-1 block text-xs font-semibold text-navy">Ruta de imagen</label>
            <input type="text" id="fSvcImg" value="${svc ? svc.image : 'assets/servicios/servicio-01.jpg'}" class="w-full rounded-lg border border-slate-300 px-3 py-2">
          </div>
        </div>
        <div>
          <label class="mb-1 block text-xs font-semibold text-navy">Descripción *</label>
          <textarea id="fSvcDesc" required rows="3" class="w-full rounded-lg border border-slate-300 px-3 py-2">${svc ? svc.description : ''}</textarea>
        </div>
        <div>
          <label class="mb-1 block text-xs font-semibold text-navy">Características (una por línea)</label>
          <textarea id="fSvcFeatures" rows="3" class="w-full rounded-lg border border-slate-300 px-3 py-2">${svc && svc.features ? svc.features.join('\n') : ''}</textarea>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button type="button" id="fSvcCancel" class="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold">Cancelar</button>
          <button type="submit" class="rounded-lg bg-primary px-4 py-2 text-xs font-medium text-white hover:bg-primary-hover">Guardar servicio</button>
        </div>
      </form>
    `
    );

    // Actualiza la vista previa del precio final con descuento
    const updateDiscountPreview = () => {
      const mode = document.getElementById('fSvcMode').value;
      const price = Number(document.getElementById('fSvcPrice').value || 0);
      const disc = Math.min(100, Math.max(0, Number(document.getElementById('fSvcDiscount').value || 0)));
      const preview = document.getElementById('fSvcFinalPreview');
      if (mode !== 'FIXED' || !price) {
        preview.textContent = mode === 'QUOTE' ? 'No aplica en cotización personalizada.' : '';
        return;
      }
      if (disc > 0) {
        const finalPrice = price * (1 - disc / 100);
        preview.textContent = `Precio final con ${disc}% de descuento: ${formatMoney(finalPrice)}`;
      } else {
        preview.textContent = 'Sin descuento aplicado.';
      }
    };
    ['fSvcMode', 'fSvcPrice', 'fSvcDiscount'].forEach((id) => {
      document.getElementById(id).addEventListener('input', updateDiscountPreview);
    });
    updateDiscountPreview();

    document.getElementById('fSvcCancel').addEventListener('click', closeModal);
    document.getElementById('serviceForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const pricingMode = document.getElementById('fSvcMode').value;
      const priceVal = document.getElementById('fSvcPrice').value;
      const discountVal = Number(document.getElementById('fSvcDiscount').value || 0);
      CNJStore.saveService({
        id: svc ? svc.id : undefined,
        name: document.getElementById('fSvcName').value.trim(),
        category: document.getElementById('fSvcCat').value.trim(),
        pricingMode,
        price: pricingMode === 'FIXED' ? Number(priceVal || 0) : null,
        discountPercent: pricingMode === 'FIXED' ? Math.min(100, Math.max(0, discountVal)) : 0,
        unit: document.getElementById('fSvcUnit').value.trim() || 'mes',
        image: document.getElementById('fSvcImg').value.trim() || 'assets/servicios/servicio-01.jpg',
        description: document.getElementById('fSvcDesc').value.trim(),
        features: document
          .getElementById('fSvcFeatures')
          .value.split('\n')
          .map((x) => x.trim())
          .filter(Boolean),
      });
      closeModal();
      renderServices();
    });
  }

  // =========================================================================
  // 3. GESTIÓN DE CLIENTES
  // =========================================================================
  function renderClients(searchQuery) {
    const q = String(searchQuery || '').toLowerCase();
    const clients = CNJStore.getClients().filter(
      (c) =>
        !q ||
        c.fullName.toLowerCase().includes(q) ||
        (c.documentNumber || '').toLowerCase().includes(q) ||
        (c.company || '').toLowerCase().includes(q)
    );
    const requests = CNJStore.getRequests();
    const meta = paginate(clients, 'clients');

    contentEl.innerHTML = `
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <input type="search" id="cliSearch" value="${searchQuery || ''}" placeholder="Buscar por nombre, documento o empresa..." class="w-full max-w-xs rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-slate-400">
        <button type="button" id="btnNewClient" class="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-hover">+ Nuevo cliente</button>
      </div>
      <div class="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
        <div class="overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th class="px-4 py-3">Cliente / Empresa</th>
                <th class="px-4 py-3">Documento</th>
                <th class="px-4 py-3">Contacto</th>
                <th class="px-4 py-3">Solicitudes</th>
                <th class="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-line">
              ${
                meta.slice.length
                  ? meta.slice
                      .map((c) => {
                        const count = requests.filter((r) => r.clientId === c.id).length;
                        return `
                    <tr class="hover:bg-slate-50/70">
                      <td class="px-4 py-3">
                        <strong class="block font-medium text-navy">${c.fullName}</strong>
                        <span class="text-xs text-muted">${c.company || 'Persona natural'}</span>
                      </td>
                      <td class="px-4 py-3 text-xs">${c.documentType || 'DNI'} ${c.documentNumber || '—'}</td>
                      <td class="px-4 py-3 text-xs">
                        <span class="block">${c.email}</span>
                        <span class="text-muted">${c.phone || '—'}</span>
                      </td>
                      <td class="px-4 py-3 font-medium text-navy">${count}</td>
                      <td class="px-4 py-3 text-right space-x-2">
                        <button type="button" data-view-cli="${c.id}" class="text-xs font-medium text-info hover:underline">Historial</button>
                        <button type="button" data-edit-cli="${c.id}" class="text-xs font-medium text-navy hover:underline">Editar</button>
                      </td>
                    </tr>
                  `;
                      })
                      .join('')
                  : '<tr><td colspan="5" class="px-4 py-8 text-center text-sm text-muted">No se encontraron clientes.</td></tr>'
              }
            </tbody>
          </table>
        </div>
        ${renderPaginationBar(meta, 'clients')}
      </div>
    `;

    bindPagination('clients', () => renderClients(searchQuery));
    document.getElementById('cliSearch').addEventListener('input', (e) => {
      const { value, selectionStart, selectionEnd } = e.target;
      paginationState.clients.page = 1;
      renderClients(value);
      // Restaura el foco y la posición del cursor tras volver a renderizar la tabla
      const input = document.getElementById('cliSearch');
      if (input) {
        input.focus();
        input.setSelectionRange(selectionStart ?? value.length, selectionEnd ?? value.length);
      }
    });
    document.getElementById('btnNewClient').addEventListener('click', () => openClientForm(null));
    contentEl.querySelectorAll('[data-edit-cli]').forEach((b) =>
      b.addEventListener('click', () => {
        const cli = CNJStore.getClients().find((c) => c.id === Number(b.dataset.editCli));
        if (cli) openClientForm(cli);
      })
    );
    contentEl.querySelectorAll('[data-view-cli]').forEach((b) =>
      b.addEventListener('click', () => {
        const cli = CNJStore.getClients().find((c) => c.id === Number(b.dataset.viewCli));
        if (!cli) return;
        const cliReqs = requests.filter((r) => r.clientId === cli.id);
        openModal(
          `Historial de ${cli.fullName}`,
          `
          <p class="mb-4 text-xs text-slate-500">${cli.company || ''} · ${cli.email} · ${cli.phone || ''}</p>
          ${
            cliReqs.length
              ? `<div class="space-y-3">${cliReqs
                  .map(
                    (r) => `
                  <div class="rounded-xl border border-slate-200 p-3.5 text-xs">
                    <div class="flex justify-between font-bold text-navy">
                      <span>${r.referenceCode} (${r.createdAt})</span>
                      <span class="text-info">${r.status}</span>
                    </div>
                    <p class="mt-1 text-slate-600">Servicios: ${(r.items || []).map((i) => i.name).join(', ')}</p>
                  </div>`
                  )
                  .join('')}</div>`
              : '<p class="text-sm text-slate-500">Este cliente aún no tiene solicitudes registradas.</p>'
          }
        `
        );
      })
    );
  }

  function openClientForm(cli) {
    openModal(
      cli ? 'Editar cliente' : 'Registrar cliente',
      `
      <form id="clientForm" class="space-y-4 text-sm">
        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label class="mb-1 block text-xs font-semibold text-navy">Nombres y apellidos *</label>
            <input type="text" id="fCliName" required value="${cli ? cli.fullName : ''}" class="w-full rounded-lg border border-slate-300 px-3 py-2">
          </div>
          <div>
            <label class="mb-1 block text-xs font-semibold text-navy">Correo *</label>
            <input type="email" id="fCliEmail" required value="${cli ? cli.email : ''}" class="w-full rounded-lg border border-slate-300 px-3 py-2">
          </div>
          <div>
            <label class="mb-1 block text-xs font-semibold text-navy">Tipo documento</label>
            <select id="fCliDocType" class="w-full rounded-lg border border-slate-300 px-3 py-2">
              <option value="DNI" ${!cli || cli.documentType === 'DNI' ? 'selected' : ''}>DNI</option>
              <option value="RUC" ${cli && cli.documentType === 'RUC' ? 'selected' : ''}>RUC</option>
              <option value="CE" ${cli && cli.documentType === 'CE' ? 'selected' : ''}>CE</option>
            </select>
          </div>
          <div>
            <label class="mb-1 block text-xs font-semibold text-navy">Número documento</label>
            <input type="text" id="fCliDocNum" value="${cli ? cli.documentNumber || '' : ''}" class="w-full rounded-lg border border-slate-300 px-3 py-2">
          </div>
          <div>
            <label class="mb-1 block text-xs font-semibold text-navy">Teléfono</label>
            <input type="text" id="fCliPhone" value="${cli ? cli.phone || '' : ''}" class="w-full rounded-lg border border-slate-300 px-3 py-2">
          </div>
          <div>
            <label class="mb-1 block text-xs font-semibold text-navy">Empresa</label>
            <input type="text" id="fCliComp" value="${cli ? cli.company || '' : ''}" class="w-full rounded-lg border border-slate-300 px-3 py-2">
          </div>
        </div>
        <div>
          <label class="mb-1 block text-xs font-semibold text-navy">Dirección</label>
          <input type="text" id="fCliAddr" value="${cli ? cli.address || '' : ''}" class="w-full rounded-lg border border-slate-300 px-3 py-2">
        </div>
        <div class="flex justify-end gap-2">
          <button type="submit" class="rounded-lg bg-primary px-4 py-2 text-xs font-medium text-white hover:bg-primary-hover">Guardar cliente</button>
        </div>
      </form>
    `
    );

    document.getElementById('clientForm').addEventListener('submit', (e) => {
      e.preventDefault();
      CNJStore.saveClient({
        id: cli ? cli.id : undefined,
        fullName: document.getElementById('fCliName').value.trim(),
        email: document.getElementById('fCliEmail').value.trim(),
        documentType: document.getElementById('fCliDocType').value,
        documentNumber: document.getElementById('fCliDocNum').value.trim(),
        phone: document.getElementById('fCliPhone').value.trim(),
        company: document.getElementById('fCliComp').value.trim(),
        address: document.getElementById('fCliAddr').value.trim(),
      });
      closeModal();
      renderClients();
    });
  }

  // =========================================================================
  // 4. GESTIÓN DE SOLICITUDES
  // =========================================================================
  function renderRequests(statusFilter) {
    const clients = CNJStore.getClients();
    const list = CNJStore.getRequests().filter((r) => !statusFilter || r.status === statusFilter);
    const meta = paginate(list, 'requests');

    contentEl.innerHTML = `
      <div class="mb-4 flex flex-wrap items-center gap-3">
        <select id="reqStatusFilter" class="rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-slate-400">
          <option value="">Todos los estados</option>
          ${REQUEST_STATUSES.map((st) => `<option value="${st}" ${statusFilter === st ? 'selected' : ''}>${st}</option>`).join('')}
        </select>
      </div>
      <div class="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
        <div class="overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th class="px-4 py-3">Referencia</th>
                <th class="px-4 py-3">Cliente</th>
                <th class="px-4 py-3">Servicios</th>
                <th class="px-4 py-3">Fecha</th>
                <th class="px-4 py-3">Estado</th>
                <th class="px-4 py-3 text-right">Acción</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-line">
              ${
                meta.slice.length
                  ? meta.slice
                      .map((r) => {
                        const cli = clients.find((c) => c.id === r.clientId);
                        return `
                    <tr class="hover:bg-slate-50/70">
                      <td class="px-4 py-3 font-medium text-navy">${r.referenceCode}</td>
                      <td class="px-4 py-3">${cli ? cli.fullName : 'Cliente #' + r.clientId}</td>
                      <td class="px-4 py-3 text-xs text-slate-600">${(r.items || []).map((i) => i.name).join(', ')}</td>
                      <td class="px-4 py-3 text-xs text-muted">${r.createdAt}</td>
                      <td class="px-4 py-3">${getStatusBadge(r.status)}</td>
                      <td class="px-4 py-3 text-right">
                        <button type="button" data-manage-req="${r.id}" class="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-primary-hover">Gestionar</button>
                      </td>
                    </tr>
                  `;
                      })
                      .join('')
                  : '<tr><td colspan="6" class="px-4 py-8 text-center text-sm text-muted">No hay solicitudes con ese filtro.</td></tr>'
              }
            </tbody>
          </table>
        </div>
        ${renderPaginationBar(meta, 'requests')}
      </div>
    `;

    bindPagination('requests', () => renderRequests(statusFilter));
    document.getElementById('reqStatusFilter').addEventListener('change', (e) => {
      paginationState.requests.page = 1;
      renderRequests(e.target.value);
    });
    contentEl.querySelectorAll('[data-manage-req]').forEach((b) =>
      b.addEventListener('click', () => openRequestDetail(Number(b.dataset.manageReq)))
    );
  }

  function openRequestDetail(reqId) {
    const req = CNJStore.getRequests().find((r) => r.id === reqId);
    if (!req) return;
    const cli = CNJStore.getClients().find((c) => c.id === req.clientId);

    openModal(
      `Solicitud ${req.referenceCode}`,
      `
      <div class="space-y-4 text-sm">
        <div class="rounded-xl bg-[#f6f4ef] p-4 text-xs">
          <p><strong class="text-navy">Cliente:</strong> ${cli ? cli.fullName : ''} (${cli ? cli.email : ''})</p>
          <p class="mt-1"><strong class="text-navy">Empresa:</strong> ${cli ? cli.company || '—' : '—'} · <strong class="text-navy">Teléfono:</strong> ${cli ? cli.phone || '—' : '—'}</p>
          <p class="mt-1"><strong class="text-navy">Comentarios del cliente:</strong> ${req.clientNotes || 'Sin comentarios'}</p>
        </div>

        <div>
          <h4 class="mb-2 text-xs font-bold uppercase text-navy">Servicios solicitados</h4>
          <ul class="space-y-1.5 text-xs">
            ${(req.items || [])
              .map(
                (i) =>
                  `<li class="flex justify-between rounded-lg border border-slate-200 px-3 py-2"><span>${i.name}</span><strong>${i.unitPrice ? formatMoney(i.unitPrice) : 'Cotización'}</strong></li>`
              )
              .join('')}
          </ul>
        </div>

        <form id="reqUpdateForm" class="space-y-3 border-t border-slate-200 pt-4">
          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="mb-1 block text-xs font-semibold text-navy">Actualizar estado</label>
              <select id="fReqStatus" class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                ${REQUEST_STATUSES.map((st) => `<option value="${st}" ${req.status === st ? 'selected' : ''}>${st}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="mb-1 block text-xs font-semibold text-navy">Motivo / nota del cambio</label>
              <input type="text" id="fReqStatusNote" placeholder="Ej. Cotización aprobada" class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
            </div>
          </div>
          <div>
            <label class="mb-1 block text-xs font-semibold text-navy">Observaciones internas</label>
            <textarea id="fReqInternal" rows="2" class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">${req.internalNotes || ''}</textarea>
          </div>
          <div class="text-right">
            <button type="submit" class="rounded-lg bg-primary px-4 py-2 text-xs font-medium text-white hover:bg-primary-hover">Guardar cambios</button>
          </div>
        </form>

        <div class="border-t border-slate-200 pt-3">
          <h4 class="mb-2 text-xs font-bold uppercase text-navy">Historial de estados</h4>
          <ul class="space-y-1.5 text-xs text-slate-600">
            ${(req.statusHistory || [])
              .map((h) => `<li><strong>${h.date}</strong> — <span class="text-navy font-semibold">${h.status}</span>: ${h.note}</li>`)
              .join('')}
          </ul>
        </div>
      </div>
    `
    );

    document.getElementById('reqUpdateForm').addEventListener('submit', (e) => {
      e.preventDefault();
      CNJStore.updateRequest(req.id, {
        status: document.getElementById('fReqStatus').value,
        statusNote: document.getElementById('fReqStatusNote').value.trim(),
        internalNotes: document.getElementById('fReqInternal').value.trim(),
      });
      closeModal();
      renderRequests();
    });
  }

  // =========================================================================
  // 5. GESTIÓN DE PROMOCIONES
  // =========================================================================
  function renderPromotions(searchQuery) {
    const q = String(searchQuery || '').toLowerCase();
    const promos = CNJStore.getPromotions(false).filter(
      (p) => !q || p.name.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q)
    );
    const meta = paginate(promos, 'promotions');

    contentEl.innerHTML = `
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <input type="search" id="promoSearch" value="${searchQuery || ''}" placeholder="Buscar promoción..." class="w-full max-w-xs rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-slate-400">
        <button type="button" id="btnNewPromo" class="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-hover">+ Nueva promoción</button>
      </div>
      <div class="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
        <div class="overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th class="px-4 py-3">Promoción</th>
                <th class="px-4 py-3">Beneficio</th>
                <th class="px-4 py-3">Vigencia</th>
                <th class="px-4 py-3">Estado</th>
                <th class="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-line">
              ${
                meta.slice.length
                  ? meta.slice
                      .map(
                        (p) => `
                  <tr class="hover:bg-slate-50/70">
                    <td class="px-4 py-3">
                      <p class="font-medium text-navy">${p.name}</p>
                      <p class="mt-0.5 max-w-xs text-xs text-slate-600">${p.description || ''}</p>
                    </td>
                    <td class="px-4 py-3 font-medium text-info">${p.benefitText || ''}</td>
                    <td class="whitespace-nowrap px-4 py-3 text-slate-600">${p.startDate} al ${p.endDate}</td>
                    <td class="px-4 py-3">
                      <span class="inline-block rounded-md px-2 py-0.5 text-xs font-medium ${p.isActive ? 'bg-ok-soft text-ok' : 'bg-slate-100 text-muted'}">${p.isActive ? 'Activa' : 'Inactiva'}</span>
                    </td>
                    <td class="whitespace-nowrap px-4 py-3 text-right space-x-2">
                      <button type="button" data-edit-promo="${p.id}" class="text-xs font-medium text-navy hover:underline">Editar</button>
                      <button type="button" data-toggle-promo="${p.id}" class="text-xs font-medium ${p.isActive ? 'text-danger hover:underline' : 'text-ok hover:underline'}">${p.isActive ? 'Desactivar' : 'Activar'}</button>
                    </td>
                  </tr>
                `
                      )
                      .join('')
                  : '<tr><td colspan="5" class="px-4 py-8 text-center text-sm text-muted">No se encontraron promociones.</td></tr>'
              }
            </tbody>
          </table>
        </div>
        ${renderPaginationBar(meta, 'promotions')}
      </div>
    `;

    bindPagination('promotions', () => renderPromotions(searchQuery));
    document.getElementById('promoSearch').addEventListener('input', (e) => {
      const { value, selectionStart, selectionEnd } = e.target;
      paginationState.promotions.page = 1;
      renderPromotions(value);
      // Restaura el foco y la posición del cursor tras volver a renderizar la tabla
      const input = document.getElementById('promoSearch');
      if (input) {
        input.focus();
        input.setSelectionRange(selectionStart ?? value.length, selectionEnd ?? value.length);
      }
    });
    document.getElementById('btnNewPromo').addEventListener('click', () => openPromoForm(null));
    contentEl.querySelectorAll('[data-edit-promo]').forEach((b) =>
      b.addEventListener('click', () => {
        const promo = CNJStore.getPromotions(false).find((p) => p.id === Number(b.dataset.editPromo));
        if (promo) openPromoForm(promo);
      })
    );
    contentEl.querySelectorAll('[data-toggle-promo]').forEach((b) =>
      b.addEventListener('click', () => {
        CNJStore.togglePromotionStatus(b.dataset.togglePromo);
        renderPromotions(searchQuery);
      })
    );
  }

  function openPromoForm(promo) {
    const services = CNJStore.getServices(true);
    const initialSelected = new Set((promo && promo.serviceIds ? promo.serviceIds : []).map(Number));

    openModal(
      promo ? 'Editar promoción' : 'Nueva promoción',
      `
      <form id="promoForm" class="space-y-5 text-sm">
        <!-- Información general -->
        <div class="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
          <p class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Información general</p>
          <div>
            <label for="fPromoName" class="mb-1 block text-xs font-semibold text-navy">Nombre de la promoción *</label>
            <input type="text" id="fPromoName" required value="${promo ? promo.name : ''}" placeholder="Ej. Campaña Cierre Contable" class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/10">
          </div>
          <div>
            <label for="fPromoDesc" class="mb-1 block text-xs font-semibold text-navy">Descripción *</label>
            <textarea id="fPromoDesc" required rows="2" placeholder="Describe brevemente en qué consiste la promoción..." class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/10">${promo ? promo.description : ''}</textarea>
          </div>
          <div>
            <label for="fPromoBenefit" class="mb-1 block text-xs font-semibold text-navy">Texto destacado del beneficio</label>
            <input type="text" id="fPromoBenefit" value="${promo ? promo.benefitText || '' : ''}" placeholder="Ej. 20% de descuento en Cierre Contable" class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/10">
          </div>
        </div>

        <!-- Descuento y vigencia -->
        <div class="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
          <p class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Descuento y vigencia</p>
          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label for="fPromoType" class="mb-1 block text-xs font-semibold text-navy">Tipo de descuento</label>
              <select id="fPromoType" class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/10">
                <option value="PERCENTAGE" ${!promo || promo.discountType === 'PERCENTAGE' ? 'selected' : ''}>Porcentaje (%)</option>
                <option value="FIXED" ${promo && promo.discountType === 'FIXED' ? 'selected' : ''}>Monto fijo (S/)</option>
                <option value="BENEFIT" ${promo && promo.discountType === 'BENEFIT' ? 'selected' : ''}>Beneficio especial</option>
              </select>
            </div>
            <div>
              <label for="fPromoVal" id="fPromoValLabel" class="mb-1 block text-xs font-semibold text-navy">Valor del descuento</label>
              <input type="number" id="fPromoVal" min="0" step="0.01" value="${promo ? promo.discountValue || 0 : 15}" class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/10">
            </div>
            <div>
              <label for="fPromoStart" class="mb-1 block text-xs font-semibold text-navy">Fecha inicio *</label>
              <input type="date" id="fPromoStart" required value="${promo ? promo.startDate : CNJStore.formatDateISO(new Date())}" class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/10">
            </div>
            <div>
              <label for="fPromoEnd" class="mb-1 block text-xs font-semibold text-navy">Fecha fin *</label>
              <input type="date" id="fPromoEnd" required value="${promo ? promo.endDate : '2026-12-31'}" class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/10">
            </div>
          </div>
        </div>

        <!-- Selector interactivo de servicios asociados -->
        <div class="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Servicios asociados</p>
              <p id="fPromoSvcCount" class="text-xs font-medium text-navy"></p>
            </div>
            <div class="flex items-center gap-2 text-xs">
              <button type="button" id="fPromoSelectAll" class="rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 transition hover:border-navy hover:text-navy">Seleccionar todos</button>
              <button type="button" id="fPromoClearAll" class="rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-500 transition hover:border-red-300 hover:text-red-600">Limpiar</button>
            </div>
          </div>

          <input
            type="search"
            id="fPromoSvcSearch"
            placeholder="Buscar servicio por nombre o categoría..."
            class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/10"
          >

          <div id="fPromoSvcList" class="grid max-h-52 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
            ${services
              .map((s) => {
                const checked = initialSelected.has(Number(s.id));
                return `
                  <label
                    data-promo-svc-item
                    data-search="${`${s.name} ${s.category}`.toLowerCase()}"
                    class="flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 transition ${
                      checked
                        ? 'border-navy bg-navy/5 shadow-xs'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }"
                  >
                    <input
                      type="checkbox"
                      name="fPromoSvc"
                      value="${s.id}"
                      ${checked ? 'checked' : ''}
                      class="mt-0.5 h-4 w-4 rounded border-slate-300 accent-navy"
                    >
                    <span class="min-w-0 flex-1">
                      <span class="block truncate text-xs font-semibold text-navy">${s.name}</span>
                      <span class="block text-[11px] text-slate-500">${s.category} · ${formatMoney(s.price)}</span>
                    </span>
                  </label>
                `;
              })
              .join('')}
          </div>
        </div>

        <div class="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
          <button type="button" id="fPromoCancel" class="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50">Cancelar</button>
          <button type="submit" class="rounded-lg bg-primary px-5 py-2 text-xs font-semibold text-white transition hover:bg-primary-hover">Guardar promoción</button>
        </div>
      </form>
    `
    );

    const typeSelect = document.getElementById('fPromoType');
    const valLabel = document.getElementById('fPromoValLabel');
    const svcCountEl = document.getElementById('fPromoSvcCount');
    const svcListEl = document.getElementById('fPromoSvcList');
    const svcSearchEl = document.getElementById('fPromoSvcSearch');

    function syncTypeLabel() {
      const t = typeSelect.value;
      valLabel.textContent =
        t === 'PERCENTAGE'
          ? 'Porcentaje de descuento (%)'
          : t === 'FIXED'
          ? 'Monto de descuento (S/)'
          : 'Valor referencial del beneficio (S/)';
    }

    function syncServiceCheckboxesUI() {
      const checkboxes = svcListEl.querySelectorAll('input[name="fPromoSvc"]');
      let count = 0;
      checkboxes.forEach((cb) => {
        if (cb.checked) count += 1;
        const card = cb.closest('[data-promo-svc-item]');
        if (card) {
          card.classList.toggle('border-navy', cb.checked);
          card.classList.toggle('bg-navy/5', cb.checked);
          card.classList.toggle('border-slate-200', !cb.checked);
          card.classList.toggle('bg-white', !cb.checked);
        }
      });
      svcCountEl.textContent =
        count === 0
          ? 'Ningún servicio seleccionado'
          : `${count} ${count === 1 ? 'servicio seleccionado' : 'servicios seleccionados'}`;
    }

    syncTypeLabel();
    syncServiceCheckboxesUI();

    typeSelect.addEventListener('change', syncTypeLabel);
    svcListEl.addEventListener('change', syncServiceCheckboxesUI);

    svcSearchEl.addEventListener('input', () => {
      const q = svcSearchEl.value.trim().toLowerCase();
      svcListEl.querySelectorAll('[data-promo-svc-item]').forEach((item) => {
        item.classList.toggle('hidden', Boolean(q) && !item.dataset.search.includes(q));
      });
    });

    document.getElementById('fPromoSelectAll').addEventListener('click', () => {
      svcListEl.querySelectorAll('[data-promo-svc-item]:not(.hidden) input[name="fPromoSvc"]').forEach((cb) => {
        cb.checked = true;
      });
      syncServiceCheckboxesUI();
    });

    document.getElementById('fPromoClearAll').addEventListener('click', () => {
      svcListEl.querySelectorAll('input[name="fPromoSvc"]').forEach((cb) => {
        cb.checked = false;
      });
      syncServiceCheckboxesUI();
    });

    document.getElementById('fPromoCancel').addEventListener('click', closeModal);

    document.getElementById('promoForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const selectedIds = Array.from(svcListEl.querySelectorAll('input[name="fPromoSvc"]:checked')).map((cb) =>
        Number(cb.value)
      );
      CNJStore.savePromotion({
        id: promo ? promo.id : undefined,
        name: document.getElementById('fPromoName').value.trim(),
        description: document.getElementById('fPromoDesc').value.trim(),
        discountType: document.getElementById('fPromoType').value,
        discountValue: Number(document.getElementById('fPromoVal').value || 0),
        startDate: document.getElementById('fPromoStart').value,
        endDate: document.getElementById('fPromoEnd').value,
        benefitText: document.getElementById('fPromoBenefit').value.trim(),
        serviceIds: selectedIds,
      });
      closeModal();
      renderPromotions();
    });
  }

  // =========================================================================
  // 6. GESTIÓN DE COMPROBANTES DE PAGO
  // =========================================================================
  function renderReceipts() {
    const receipts = CNJStore.getReceipts();
    const clients = CNJStore.getClients();
    const meta = paginate(receipts, 'receipts');

    contentEl.innerHTML = `
      <div class="mb-4 flex justify-end">
        <button type="button" id="btnNewReceipt" class="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-hover">+ Registrar comprobante</button>
      </div>
      <div class="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
        <div class="overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th class="px-4 py-3">Referencia</th>
                <th class="px-4 py-3">Cliente</th>
                <th class="px-4 py-3">Fecha pago</th>
                <th class="px-4 py-3">Importe</th>
                <th class="px-4 py-3">Archivo</th>
                <th class="px-4 py-3">Estado</th>
                <th class="px-4 py-3 text-right">Validar</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-line">
              ${
                meta.slice.length
                  ? meta.slice
                      .map((rec) => {
                        const cli = clients.find((c) => c.id === rec.clientId);
                        return `
                    <tr class="hover:bg-slate-50/70">
                      <td class="px-4 py-3 font-medium text-navy">${rec.referenceCode}</td>
                      <td class="px-4 py-3">${cli ? cli.fullName : '—'}</td>
                      <td class="px-4 py-3 text-xs text-muted">${rec.paymentDate}</td>
                      <td class="px-4 py-3 font-medium text-navy">${formatMoney(rec.amount)}</td>
                      <td class="px-4 py-3 text-xs">
                        ${
                          rec.fileDataUrl
                            ? `<a href="${rec.fileDataUrl}" download="${rec.fileName}" class="font-medium text-info hover:underline">${rec.fileName}</a>`
                            : `<span class="text-muted">${rec.fileName}</span>`
                        }
                      </td>
                      <td class="px-4 py-3">${getStatusBadge(rec.status)}</td>
                      <td class="px-4 py-3 text-right">
                        <select data-rec-status="${rec.id}" class="rounded-lg border border-line bg-white px-2 py-1 text-xs outline-none focus:border-slate-400">
                          ${RECEIPT_STATUSES.map((st) => `<option value="${st}" ${rec.status === st ? 'selected' : ''}>${st}</option>`).join('')}
                        </select>
                      </td>
                    </tr>
                  `;
                      })
                      .join('')
                  : '<tr><td colspan="7" class="px-4 py-8 text-center text-sm text-muted">No hay comprobantes registrados.</td></tr>'
              }
            </tbody>
          </table>
        </div>
        ${renderPaginationBar(meta, 'receipts')}
      </div>
    `;

    bindPagination('receipts', () => renderReceipts());

    contentEl.querySelectorAll('[data-rec-status]').forEach((sel) =>
      sel.addEventListener('change', () => {
        CNJStore.updateReceiptStatus(sel.dataset.recStatus, sel.value, `Estado actualizado a ${sel.value}`);
        renderReceipts();
      })
    );

    document.getElementById('btnNewReceipt').addEventListener('click', () => {
      const reqs = CNJStore.getRequests();
      openModal(
        'Registrar comprobante de pago',
        `
        <form id="adminReceiptForm" class="space-y-4 text-sm">
          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="mb-1 block text-xs font-semibold text-navy">Solicitud asociada *</label>
              <select id="fRecRef" required class="w-full rounded-lg border border-slate-300 px-3 py-2">
                ${reqs.map((r) => `<option value="${r.referenceCode}">${r.referenceCode} (${r.status})</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="mb-1 block text-xs font-semibold text-navy">Fecha de pago *</label>
              <input type="date" id="fRecDate" required value="${CNJStore.formatDateISO(new Date())}" class="w-full rounded-lg border border-slate-300 px-3 py-2">
            </div>
            <div>
              <label class="mb-1 block text-xs font-semibold text-navy">Importe (S/) *</label>
              <input type="number" id="fRecAmount" required min="1" step="0.01" class="w-full rounded-lg border border-slate-300 px-3 py-2">
            </div>
            <div>
              <label class="mb-1 block text-xs font-semibold text-navy">Estado inicial</label>
              <select id="fRecStatus" class="w-full rounded-lg border border-slate-300 px-3 py-2">
                ${RECEIPT_STATUSES.map((st) => `<option value="${st}">${st}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="text-right">
            <button type="submit" class="rounded-lg bg-primary px-4 py-2 text-xs font-medium text-white hover:bg-primary-hover">Registrar</button>
          </div>
        </form>
      `
      );

      document.getElementById('adminReceiptForm').addEventListener('submit', (e) => {
        e.preventDefault();
        CNJStore.createReceipt({
          referenceCode: document.getElementById('fRecRef').value,
          paymentDate: document.getElementById('fRecDate').value,
          amount: Number(document.getElementById('fRecAmount').value),
          status: document.getElementById('fRecStatus').value,
          fileName: 'registro-manual.pdf',
        });
        closeModal();
        renderReceipts();
      });
    });
  }

  // =========================================================================
  // 7. GESTIÓN DE GASTOS
  // =========================================================================
  function renderExpenses() {
    const expenses = CNJStore.getExpenses();
    const total = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const meta = paginate(expenses, 'expenses');

    contentEl.innerHTML = `
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p class="text-sm font-medium text-navy">Total de gastos registrados: <strong class="font-semibold text-navy">${formatMoney(total)}</strong></p>
        <button type="button" id="btnNewExpense" class="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-hover">+ Registrar gasto</button>
      </div>
      <div class="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
        <div class="overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th class="px-4 py-3">Fecha</th>
                <th class="px-4 py-3">Categoría</th>
                <th class="px-4 py-3">Descripción</th>
                <th class="px-4 py-3 text-right">Importe</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-line">
              ${
                meta.slice.length
                  ? meta.slice
                      .map(
                        (e) => `
                  <tr class="hover:bg-slate-50/70">
                    <td class="px-4 py-3 text-xs text-muted">${e.expenseDate}</td>
                    <td class="px-4 py-3"><span class="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-navy">${e.category}</span></td>
                    <td class="px-4 py-3">${e.description}</td>
                    <td class="px-4 py-3 text-right font-medium text-navy">${formatMoney(e.amount)}</td>
                  </tr>
                `
                      )
                      .join('')
                  : '<tr><td colspan="4" class="px-4 py-8 text-center text-sm text-muted">No hay gastos registrados.</td></tr>'
              }
            </tbody>
          </table>
        </div>
        ${renderPaginationBar(meta, 'expenses')}
      </div>
    `;

    bindPagination('expenses', () => renderExpenses());

    document.getElementById('btnNewExpense').addEventListener('click', () => {
      openModal(
        'Registrar gasto operativo',
        `
        <form id="expenseForm" class="space-y-4 text-sm">
          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="mb-1 block text-xs font-semibold text-navy">Categoría *</label>
              <input type="text" id="fExpCat" required value="Operativo" class="w-full rounded-lg border border-slate-300 px-3 py-2">
            </div>
            <div>
              <label class="mb-1 block text-xs font-semibold text-navy">Fecha *</label>
              <input type="date" id="fExpDate" required value="${CNJStore.formatDateISO(new Date())}" class="w-full rounded-lg border border-slate-300 px-3 py-2">
            </div>
          </div>
          <div>
            <label class="mb-1 block text-xs font-semibold text-navy">Descripción *</label>
            <input type="text" id="fExpDesc" required class="w-full rounded-lg border border-slate-300 px-3 py-2">
          </div>
          <div>
            <label class="mb-1 block text-xs font-semibold text-navy">Importe (S/) *</label>
            <input type="number" id="fExpAmount" required min="1" step="0.01" class="w-full rounded-lg border border-slate-300 px-3 py-2">
          </div>
          <div class="text-right">
            <button type="submit" class="rounded-lg bg-primary px-4 py-2 text-xs font-medium text-white hover:bg-primary-hover">Guardar gasto</button>
          </div>
        </form>
      `
      );

      document.getElementById('expenseForm').addEventListener('submit', (e) => {
        e.preventDefault();
        CNJStore.saveExpense({
          category: document.getElementById('fExpCat').value.trim(),
          expenseDate: document.getElementById('fExpDate').value,
          description: document.getElementById('fExpDesc').value.trim(),
          amount: Number(document.getElementById('fExpAmount').value),
        });
        closeModal();
        renderExpenses();
      });
    });
  }

  // =========================================================================
  // 8. MÓDULO DE REPORTES ESTADÍSTICOS (4 REPORTES + EXPORTACIÓN)
  // =========================================================================
  function renderReports(filters) {
    destroyCharts();
    const f = filters || { year: String(new Date().getFullYear()), month: '' };

    // Solo contrataciones confirmadas y comprobantes validados
    const contracted = CNJStore.getRequests().filter((r) => {
      if (r.status !== 'Contratado') return false;
      const d = r.contractedAt || r.createdAt || '';
      if (f.year && !d.startsWith(f.year)) return false;
      if (f.month && d.slice(5, 7) !== f.month) return false;
      return true;
    });

    const validReceipts = CNJStore.getReceipts().filter((r) => {
      if (r.status !== 'Validado') return false;
      const d = r.paymentDate || '';
      if (f.year && !d.startsWith(f.year)) return false;
      if (f.month && d.slice(5, 7) !== f.month) return false;
      return true;
    });

    const expenses = CNJStore.getExpenses().filter((e) => {
      const d = e.expenseDate || '';
      if (f.year && !d.startsWith(f.year)) return false;
      if (f.month && d.slice(5, 7) !== f.month) return false;
      return true;
    });

    const months = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
    const monthLabels = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

    const salesByMonth = months.map((m) =>
      validReceipts.filter((r) => (r.paymentDate || '').slice(5, 7) === m).reduce((s, r) => s + Number(r.amount || 0), 0)
    );
    const expensesByMonth = months.map((m) =>
      expenses.filter((e) => (e.expenseDate || '').slice(5, 7) === m).reduce((s, e) => s + Number(e.amount || 0), 0)
    );

    const totalSales = validReceipts.reduce((s, r) => s + Number(r.amount || 0), 0);
    const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const netDiff = totalSales - totalExpenses;

    // Ventas y ranking por servicio (solo contrataciones confirmadas)
    const serviceMap = {};
    contracted.forEach((req) => {
      (req.items || []).forEach((item) => {
        if (!serviceMap[item.name]) {
          serviceMap[item.name] = { name: item.name, count: 0, revenue: 0 };
        }
        serviceMap[item.name].count += Number(item.quantity || 1);
        serviceMap[item.name].revenue += Number(item.unitPrice || 0) * Number(item.quantity || 1);
      });
    });

    const serviceStats = Object.values(serviceMap);
    const totalServiceRev = serviceStats.reduce((s, x) => s + x.revenue, 0) || 1;
    const totalServiceCount = serviceStats.reduce((s, x) => s + x.count, 0) || 1;
    const byRevenue = serviceStats.slice().sort((a, b) => b.revenue - a.revenue);
    const byDemand = serviceStats.slice().sort((a, b) => b.count - a.count);

    contentEl.innerHTML = `
      <div class="no-print mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div class="flex flex-wrap items-center gap-3">
          <select id="repYear" class="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="2026" ${f.year === '2026' ? 'selected' : ''}>Año 2026</option>
            <option value="2025" ${f.year === '2025' ? 'selected' : ''}>Año 2025</option>
            <option value="" ${!f.year ? 'selected' : ''}>Todos los años</option>
          </select>
          <select id="repMonth" class="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">Todos los meses</option>
            ${months.map((m, idx) => `<option value="${m}" ${f.month === m ? 'selected' : ''}>${monthLabels[idx]}</option>`).join('')}
          </select>
        </div>
        <div class="flex gap-2">
          <button type="button" id="btnExportCsv" class="rounded-full border border-navy px-4 py-2 text-xs font-semibold text-navy hover:bg-navy hover:text-white">Exportar Excel (CSV)</button>
          <button type="button" id="btnExportPdf" class="rounded-lg bg-primary px-4 py-2 text-xs font-medium text-white hover:bg-primary-hover">Imprimir / PDF</button>
        </div>
      </div>

      <div class="mb-6 grid gap-4 sm:grid-cols-3">
        <div class="rounded-2xl border border-slate-200 bg-white p-5">
          <p class="text-xs font-semibold uppercase text-slate-500">Total ventas validadas</p>
          <p class="mt-1 text-2xl font-bold text-emerald-700">${formatMoney(totalSales)}</p>
        </div>
        <div class="rounded-2xl border border-slate-200 bg-white p-5">
          <p class="text-xs font-semibold uppercase text-slate-500">Total gastos</p>
          <p class="mt-1 text-2xl font-bold text-red-600">${formatMoney(totalExpenses)}</p>
        </div>
        <div class="rounded-2xl border border-slate-200 bg-white p-5">
          <p class="text-xs font-semibold uppercase text-slate-500">Resultado neto (Ventas - Gastos)</p>
          <p class="mt-1 text-2xl font-bold ${netDiff >= 0 ? 'text-navy' : 'text-red-700'}">${formatMoney(netDiff)}</p>
        </div>
      </div>

      <div class="grid gap-6 lg:grid-cols-2">
        <div class="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 class="mb-3 text-sm font-bold text-navy">4.1 Ventas por mes</h3>
          <div class="relative h-64">
            <canvas id="repSalesMonthChart"></canvas>
          </div>
        </div>
        <div class="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 class="mb-3 text-sm font-bold text-navy">4.2 Ventas vs. Gastos</h3>
          <div class="relative h-64">
            <canvas id="repSalesExpensesChart"></canvas>
          </div>
        </div>
        <div class="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 class="mb-3 text-sm font-bold text-navy">4.3 Ventas por servicio</h3>
          <table class="w-full text-left text-xs">
            <thead class="border-b border-slate-200 text-slate-500">
              <tr><th class="py-2">Servicio</th><th class="py-2">Cant.</th><th class="py-2">Importe</th><th class="py-2 text-right">%</th></tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${byRevenue
                .map(
                  (s) =>
                    `<tr><td class="py-2 font-medium text-navy">${s.name}</td><td class="py-2">${s.count}</td><td class="py-2 font-semibold">${formatMoney(s.revenue)}</td><td class="py-2 text-right">${((s.revenue / totalServiceRev) * 100).toFixed(1)}%</td></tr>`
                )
                .join('') || '<tr><td colspan="4" class="py-4 text-center text-slate-400">Sin contrataciones en el periodo.</td></tr>'}
            </tbody>
          </table>
        </div>
        <div class="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 class="mb-3 text-sm font-bold text-navy">4.4 Ranking de servicios más contratados</h3>
          <table class="w-full text-left text-xs">
            <thead class="border-b border-slate-200 text-slate-500">
              <tr><th class="py-2">#</th><th class="py-2">Servicio</th><th class="py-2">Contrataciones</th><th class="py-2 text-right">Participación</th></tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${byDemand
                .map(
                  (s, idx) =>
                    `<tr><td class="py-2 font-bold text-info">${idx + 1}</td><td class="py-2 font-medium text-navy">${s.name}</td><td class="py-2 font-bold">${s.count}</td><td class="py-2 text-right">${((s.count / totalServiceCount) * 100).toFixed(1)}%</td></tr>`
                )
                .join('') || '<tr><td colspan="4" class="py-4 text-center text-slate-400">Sin contrataciones en el periodo.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;

    activeCharts.push(
      new Chart(document.getElementById('repSalesMonthChart'), {
        type: 'bar',
        data: {
          labels: monthLabels,
          datasets: [{ label: 'Ventas (S/)', data: salesByMonth, backgroundColor: '#0f172a', borderRadius: 6 }],
        },
        // La altura la controla el contenedor (h-64), no la proporción automática
        options: { responsive: true, maintainAspectRatio: false },
      })
    );

    activeCharts.push(
      new Chart(document.getElementById('repSalesExpensesChart'), {
        type: 'line',
        data: {
          labels: monthLabels,
          datasets: [
            { label: 'Ventas (S/)', data: salesByMonth, borderColor: '#047857', backgroundColor: 'rgba(4,120,87,0.12)', tension: 0.3, fill: true },
            { label: 'Gastos (S/)', data: expensesByMonth, borderColor: '#0f172a', backgroundColor: 'rgba(15,23,42,0.08)', tension: 0.3, fill: true },
          ],
        },
        // La altura la controla el contenedor (h-64), no la proporción automática
        options: { responsive: true, maintainAspectRatio: false },
      })
    );

    document.getElementById('repYear').addEventListener('change', (e) => renderReports({ year: e.target.value, month: f.month }));
    document.getElementById('repMonth').addEventListener('change', (e) => renderReports({ year: f.year, month: e.target.value }));
    document.getElementById('btnExportPdf').addEventListener('click', () => window.print());
    document.getElementById('btnExportCsv').addEventListener('click', () => {
      const rows = [
        ['Mes', 'Ventas (S/)', 'Gastos (S/)', 'Diferencia (S/)'],
        ...monthLabels.map((m, i) => [m, salesByMonth[i].toFixed(2), expensesByMonth[i].toFixed(2), (salesByMonth[i] - expensesByMonth[i]).toFixed(2)]),
      ];
      const csv = '\uFEFF' + rows.map((r) => r.join(',')).join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `reporte-cnj-${f.year || 'todos'}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  navigate('dashboard');
})();
