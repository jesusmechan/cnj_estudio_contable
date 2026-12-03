// Servicios activos obtenidos dinámicamente desde CNJStore (misma fuente que admin.html)
const servicios = (window.CNJStore ? window.CNJStore.getServices(true) : []).map((s) => {
  const pricing = window.CNJStore
    ? window.CNJStore.getEffectiveServicePricing(s)
    : {
        basePrice: Number(s.price || 0),
        finalPrice: Number(s.price || 0),
        discountPercent: Math.min(100, Math.max(0, Number(s.discountPercent || 0))),
        campaign: null,
      };
  return {
    id: s.id,
    nombre: s.name,
    categoria: s.category,
    descripcion: s.description,
    precio: s.pricingMode === "FIXED" ? pricing.basePrice : null,
    precioFinal: s.pricingMode === "FIXED" ? pricing.finalPrice : null,
    descuento: pricing.discountPercent,
    campana: pricing.campaign ? pricing.campaign.name : null,
    pricingMode: s.pricingMode || "FIXED",
    unidad: s.unit || "mes",
    imagen: s.image || "assets/servicios/servicio-01.jpg",
    imagenSlider: s.sliderImage || s.image || "assets/servicios/slider-01.jpg",
    destacado: Boolean(s.isFeatured),
  };
});

const categorias = ["Todas", ...new Set(servicios.map((servicio) => servicio.categoria))];

const state = {
  modo: "dinamica",
  terminoDinamico: "",
  terminoEstatico: "",
  categoria: "Todas",
  slide: 0,
};

const searchInput = document.getElementById("searchInput");
const searchForm = document.getElementById("searchForm");
const searchButton = document.getElementById("searchButton");
const resetButton = document.getElementById("resetButton");
const searchHint = document.getElementById("searchHint");
const resultsCount = document.getElementById("resultsCount");
const productosGrid = document.getElementById("productosGrid");
const emptyState = document.getElementById("emptyState");
const categoryFilters = document.getElementById("categoryFilters");
const sliderTrack = document.getElementById("sliderTrack");
const sliderDots = document.getElementById("sliderDots");
const sliderPrev = document.getElementById("sliderPrev");
const sliderNext = document.getElementById("sliderNext");
const modoButtons = document.querySelectorAll("[data-modo]");

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const enterObserver = !reduceMotion && "IntersectionObserver" in window
  ? new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-in");
      enterObserver.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" })
  : null;

const observeEnter = (elements) => {
  if (!document.body.classList.contains("page-ready")) return;
  elements.forEach((el) => {
    if (enterObserver) enterObserver.observe(el);
    else el.classList.add("is-in");
  });
};

document.addEventListener("page:ready", () => {
  observeEnter(document.querySelectorAll(".enter-reveal:not(.is-in)"));
}, { once: true });

const destacados = servicios.filter((servicio) => servicio.destacado).slice(0, 5);

const formatPrecio = (servicio) => {
  if (servicio.pricingMode === "QUOTE" || servicio.precio == null) {
    return "Cotización personalizada";
  }
  const sufijo = servicio.unidad === "mes" ? "/ mes" : "(pago único)";
  if (servicio.descuento > 0 && servicio.precioFinal != null && servicio.precioFinal < servicio.precio) {
    return `<span class="block text-xs font-normal text-slate-400 line-through">S/ ${Number(servicio.precio).toLocaleString("es-PE")}</span>S/ ${Number(servicio.precioFinal).toLocaleString("es-PE")} ${sufijo}`;
  }
  const monto = `S/ ${Number(servicio.precio).toLocaleString("es-PE")}`;
  return servicio.unidad === "mes" ? `Desde ${monto} / mes` : `${monto} (pago único)`;
};

const getTerminoActivo = () => (
  state.modo === "dinamica" ? state.terminoDinamico : state.terminoEstatico
);

const normalizarTexto = (texto) => texto
  .toLowerCase()
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9\s]/g, " ")
  .replace(/\s+/g, " ")
  .trim();

const filtrarServicios = () => {
  const tokens = normalizarTexto(getTerminoActivo()).split(" ").filter(Boolean);

  return servicios.filter((servicio) => {
    const coincideCategoria = state.categoria === "Todas" || servicio.categoria === state.categoria;
    const texto = normalizarTexto(
      `${servicio.nombre} ${servicio.categoria} ${servicio.descripcion}`
    );
    const coincideTexto = tokens.every((token) => texto.includes(token));
    return coincideCategoria && coincideTexto;
  });
};

const getVisibleSlides = () => 1;

const goToSlide = (index) => {
  if (!destacados.length || !sliderTrack) return;

  const visible = getVisibleSlides();
  const maxIndex = Math.max(0, destacados.length - visible);
  state.slide = Math.min(Math.max(index, 0), maxIndex);

  sliderTrack.style.transform = `translateX(-${state.slide * (100 / visible)}%)`;

  document.querySelectorAll("[data-dot]").forEach((dot, i) => {
    dot.classList.toggle("is-active", i === state.slide);
  });

  if (sliderPrev) sliderPrev.disabled = state.slide === 0;
  if (sliderNext) sliderNext.disabled = state.slide === maxIndex;
};

const renderSlider = () => {
  if (!sliderTrack || !sliderDots) return;

  sliderTrack.innerHTML = destacados.map((servicio) => `
    <article class="slider-card">
      <img src="${servicio.imagenSlider}" alt="${servicio.nombre}">
    </article>
  `).join("");

  sliderDots.innerHTML = destacados.map((_, index) => `
    <button type="button" data-dot="${index}" class="slider-dot ${index === 0 ? "is-active" : ""}" aria-label="Ir al slide ${index + 1}"></button>
  `).join("");
};

const renderCategorias = () => {
  if (!categoryFilters) return;

  categoryFilters.innerHTML = categorias.map((categoria) => {
    const active = categoria === state.categoria;
    return `
      <button type="button" data-categoria="${categoria}" class="chip ${active ? "is-active" : ""}">
        ${categoria}
      </button>
    `;
  }).join("");
};

const renderCatalogo = () => {
  if (!productosGrid || !emptyState || !resultsCount) return;

  const resultados = filtrarServicios();
  resultsCount.textContent = `Mostrando ${resultados.length} de ${servicios.length} servicios`;
  emptyState.classList.toggle("hidden", resultados.length > 0);
  productosGrid.classList.toggle("hidden", resultados.length === 0);

  productosGrid.innerHTML = resultados.map((servicio, index) => `
    <article style="--enter-delay: ${(index % 3) * 90}ms" class="service-card enter-reveal group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-xl">
      <div class="relative">
        <span class="absolute left-4 top-4 z-10 rounded-full bg-navy px-3 py-1 text-xs font-bold text-white">${String(servicio.id).padStart(2, "0")}</span>
        ${servicio.descuento > 0 && servicio.pricingMode === "FIXED" ? `<span class="absolute right-4 top-4 z-10 rounded-full bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white">-${servicio.descuento}%</span>` : ""}
        <img src="${servicio.imagen}" alt="${servicio.nombre}" class="h-44 w-full object-cover transition duration-500 group-hover:scale-105">
      </div>
      <div class="flex flex-1 flex-col p-6">
        <p class="mb-2 text-xs font-bold uppercase tracking-wider text-gold">${servicio.categoria}</p>
        <h3 class="mb-3 text-lg font-bold text-navy">${servicio.nombre}</h3>
        <p class="mb-4 flex-1 text-sm leading-relaxed text-slate-500">${servicio.descripcion}</p>
        <div class="mt-auto flex items-center justify-between gap-3">
          <span class="font-bold text-gold">${formatPrecio(servicio)}</span>
          <button type="button" data-add-to-cart="${servicio.id}" class="catalog-card__cta">+ Agregar</button>
        </div>
      </div>
    </article>
  `).join("");

  observeEnter(productosGrid.querySelectorAll(".enter-reveal"));
};

const actualizarModo = () => {
  const esDinamica = state.modo === "dinamica";
  searchButton.disabled = esDinamica;
  searchHint.textContent = esDinamica
    ? "Modo dinámica: los resultados se filtran mientras escribes."
    : "Modo estática: escribe el término y pulsa Buscar.";

  modoButtons.forEach((boton) => {
    boton.classList.toggle("is-active", boton.dataset.modo === state.modo);
  });
};

if (searchInput && searchForm && searchButton && resetButton) {
  modoButtons.forEach((boton) => {
    boton.addEventListener("click", () => {
      state.modo = boton.dataset.modo;
      actualizarModo();
      if (state.modo === "dinamica") {
        state.terminoDinamico = searchInput.value;
        renderCatalogo();
      }
    });
  });

  searchInput.addEventListener("input", () => {
    if (state.modo !== "dinamica") return;
    state.terminoDinamico = searchInput.value;
    renderCatalogo();
  });

  searchForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (state.modo === "estatica") {
      state.terminoEstatico = searchInput.value;
      renderCatalogo();
    }
  });

  resetButton.addEventListener("click", () => {
    searchInput.value = "";
    state.terminoDinamico = "";
    state.terminoEstatico = "";
    state.categoria = "Todas";
    renderCategorias();
    renderCatalogo();
    searchInput.focus();
  });

  categoryFilters.addEventListener("click", (event) => {
    const boton = event.target.closest("[data-categoria]");
    if (!boton) return;
    state.categoria = boton.dataset.categoria;
    renderCategorias();
    renderCatalogo();
  });

  renderSlider();
  goToSlide(0);
  renderCategorias();
  actualizarModo();
  renderCatalogo();

  sliderPrev?.addEventListener("click", () => goToSlide(state.slide - 1));
  sliderNext?.addEventListener("click", () => goToSlide(state.slide + 1));
  sliderDots?.addEventListener("click", (event) => {
    const dot = event.target.closest("[data-dot]");
    if (!dot) return;
    goToSlide(Number(dot.dataset.dot));
  });

  window.addEventListener("resize", () => goToSlide(state.slide));

  setInterval(() => {
    const visible = getVisibleSlides();
    const maxIndex = Math.max(0, destacados.length - visible);
    goToSlide(state.slide >= maxIndex ? 0 : state.slide + 1);
  }, 7000);
}
