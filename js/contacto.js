// Slider de 5 imágenes para la página de contacto
(function () {
  const slides = [
    {
      image: "assets/servicios/slider-01.jpg",
      alt: "Asesoría contable y tributaria SUNAT en CNJ - Integridad Contable",
    },
    {
      image: "assets/servicios/slider-02.jpg",
      alt: "Gestión de libros electrónicos y estados financieros",
    },
    {
      image: "assets/servicios/slider-03.jpg",
      alt: "Planificación financiera y asesoría para MYPES",
    },
    {
      image: "assets/servicios/slider-04.jpg",
      alt: "Auditoría contable y cumplimiento normativo",
    },
    {
      image: "assets/servicios/slider-05.jpg",
      alt: "Atención personalizada en nuestra sucursal de San Isidro",
    },
  ];

  const sliderTrack = document.getElementById("sliderTrack");
  const sliderDots = document.getElementById("sliderDots");
  const sliderPrev = document.getElementById("sliderPrev");
  const sliderNext = document.getElementById("sliderNext");

  if (!sliderTrack || !sliderDots) return;

  let currentSlide = 0;
  let autoPlayTimer = null;

  const renderSlider = () => {
    sliderTrack.innerHTML = slides
      .map(
        (slide) => `
      <article class="slider-card">
        <img src="${slide.image}" alt="${slide.alt}">
      </article>
    `
      )
      .join("");

    sliderDots.innerHTML = slides
      .map(
        (_, index) => `
      <button type="button" data-dot="${index}" class="slider-dot ${index === 0 ? "is-active" : ""}" aria-label="Ir al slide ${index + 1}"></button>
    `
      )
      .join("");
  };

  const goToSlide = (index) => {
    const maxIndex = slides.length - 1;
    currentSlide = Math.min(Math.max(index, 0), maxIndex);

    sliderTrack.style.transform = `translateX(-${currentSlide * 100}%)`;

    sliderDots.querySelectorAll("[data-dot]").forEach((dot, i) => {
      dot.classList.toggle("is-active", i === currentSlide);
    });

    if (sliderPrev) sliderPrev.disabled = currentSlide === 0;
    if (sliderNext) sliderNext.disabled = currentSlide === maxIndex;
  };

  const startAutoPlay = () => {
    stopAutoPlay();
    autoPlayTimer = window.setInterval(() => {
      const next = currentSlide >= slides.length - 1 ? 0 : currentSlide + 1;
      goToSlide(next);
    }, 5000);
  };

  const stopAutoPlay = () => {
    if (autoPlayTimer) {
      window.clearInterval(autoPlayTimer);
      autoPlayTimer = null;
    }
  };

  renderSlider();
  goToSlide(0);
  startAutoPlay();

  if (sliderPrev) {
    sliderPrev.addEventListener("click", () => {
      goToSlide(currentSlide - 1);
      startAutoPlay();
    });
  }

  if (sliderNext) {
    sliderNext.addEventListener("click", () => {
      goToSlide(currentSlide + 1);
      startAutoPlay();
    });
  }

  sliderDots.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-dot]");
    if (!btn) return;
    goToSlide(Number(btn.dataset.dot));
    startAutoPlay();
  });
})();
