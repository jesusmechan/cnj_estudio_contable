/**
 * Capa de datos, autenticación y persistencia local para CNJ - Integridad Contable.
 * Gestiona servicios, promociones, clientes, solicitudes, comprobantes, gastos,
 * auditoría y lista de solicitud de servicios usando localStorage.
 */

(function (global) {
  'use strict';

  const DB_KEY = 'cnj_estudio_contable_db_v2';
  const SESSION_KEY = 'cnj_admin_session_v1';
  const CLIENT_SESSION_KEY = 'cnj_client_session_v1';
  const CART_KEY = 'cnj_service_cart_v1';
  const PASSWORD_SALT = 'CNJ_2026_INTEGRIDAD_SALT';

  /**
   * Implementación pura en JavaScript de SHA-256 para asegurar compatibilidad
   * incluso cuando el sitio se abre directamente mediante file://.
   */
  function sha256(ascii) {
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }

    const mathPow = Math.pow;
    const maxWord = mathPow(2, 32);
    let result = '';
    const words = [];
    const asciiBitLength = ascii.length * 8;

    const hash = [];
    const k = [];
    let primeCounter = 0;
    const isComposite = {};

    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) {
          isComposite[i] = candidate;
        }
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }

    ascii += '\x80';
    while ((ascii.length % 64) - 56) ascii += '\x00';
    for (let i = 0; i < ascii.length; i++) {
      const j = ascii.charCodeAt(i);
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;

    for (let j = 0; j < words.length;) {
      const w = words.slice(j, (j += 16));
      const oldHash = hash.slice(0);

      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15];
        const w2 = w[i - 2];
        const a = hash[0];
        const e = hash[4];
        const temp1 =
          hash[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & hash[5]) ^ (~e & hash[6])) +
          k[i] +
          (w[i] =
            i < 16
              ? w[i]
              : (w[i - 16] +
                  (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                  w[i - 7] +
                  (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
                0);
        const temp2 =
          (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

        hash.unshift((temp1 + temp2) | 0);
        hash[4] = (hash[4] + temp1) | 0;
        hash.pop();
      }

      for (let i = 0; i < 8; i++) {
        hash[i] = (hash[i] + oldHash[i]) | 0;
      }
    }

    for (let i = 0; i < 8; i++) {
      for (let j = 3; j + 1; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? '0' : '') + b.toString(16);
      }
    }
    return result;
  }

  function hashPassword(plainPassword) {
    return sha256(PASSWORD_SALT + ':' + String(plainPassword));
  }

  function formatDateISO(date) {
    const d = date instanceof Date ? date : new Date(date);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function createSeedData() {
    const today = new Date();
    const year = today.getFullYear();

    // Servicios iniciales basados en el catálogo existente de CNJ
    const services = [
      {
        id: 1,
        name: 'Gestión y Declaración Tributaria SUNAT',
        category: 'Tributario',
        description: 'Cálculo, preparación y presentación de PDT, PLAME y SIRE. Evitamos multas y mantenemos tu RUC al día.',
        benefits: ['Cumplimiento puntual ante SUNAT', 'Prevención de multas e intereses', 'Reportes mensuales claros'],
        features: ['Declaración PDT 621 y PLAME', 'Gestión de SIRE compras y ventas', 'Atención de esquelas básicas'],
        pricingMode: 'FIXED',
        price: 350,
        unit: 'mes',
        image: 'assets/servicios/servicio-01.jpg',
        sliderImage: 'assets/servicios/slider-01.jpg',
        isFeatured: true,
        isActive: true,
        createdAt: `${year}-01-05`,
      },
      {
        id: 2,
        name: 'Contabilidad Integral y Libros Electrónicos',
        category: 'Contabilidad',
        description: 'Registro de comprobantes, control de libros electrónicos y estados financieros oportunos para tu MYPE.',
        benefits: ['Información financiera confiable', 'Libros electrónicos al día', 'Acompañamiento contable continuo'],
        features: ['Registro de compras y ventas', 'Conciliación bancaria mensual', 'Estados financieros periódicos'],
        pricingMode: 'FIXED',
        price: 500,
        unit: 'mes',
        image: 'assets/servicios/servicio-02.jpg',
        sliderImage: 'assets/servicios/slider-02.jpg',
        isFeatured: true,
        isActive: true,
        createdAt: `${year}-01-05`,
      },
      {
        id: 3,
        name: 'Asesoría Financiera y Planificación Fiscal',
        category: 'Financiero',
        description: 'Estrategias legales para optimizar la carga tributaria y mejorar la rentabilidad del negocio.',
        benefits: ['Optimización tributaria legal', 'Mejor control del flujo de caja', 'Soporte para decisiones gerenciales'],
        features: ['Diagnóstico tributario integral', 'Proyección de impuestos y flujo', 'Reuniones mensuales de gerencia'],
        pricingMode: 'FIXED',
        price: 800,
        unit: 'mes',
        image: 'assets/servicios/servicio-03.jpg',
        sliderImage: 'assets/servicios/slider-03.jpg',
        isFeatured: true,
        isActive: true,
        createdAt: `${year}-01-05`,
      },
      {
        id: 4,
        name: 'Constitución de Empresas',
        category: 'Societario',
        description: 'Minuta, inscripción en SUNARP, RUC, clave SOL y régimen tributario inicial para tu nueva empresa.',
        benefits: ['Formalización rápida y segura', 'Elección óptima de régimen tributario', 'Acompañamiento notarial y registral'],
        features: ['Búsqueda y reserva de nombre', 'Elaboración de minuta y estatutos', 'Obtención de RUC y clave SOL'],
        pricingMode: 'FIXED',
        price: 650,
        unit: 'único',
        image: 'assets/servicios/servicio-04.jpg',
        sliderImage: 'assets/servicios/slider-04.jpg',
        isFeatured: true,
        isActive: true,
        createdAt: `${year}-01-06`,
      },
      {
        id: 5,
        name: 'Alta de RUC y Régimen Tributario',
        category: 'Tributario',
        description: 'Inscripción en SUNAT, elección de NRUS, RER, MYPE o Régimen General y configuración de clave SOL.',
        benefits: ['Inicio ordenado ante SUNAT', 'Evita sobrecostos tributarios', 'Guía de emisión de comprobantes'],
        features: ['Evaluación de régimen ideal', 'Trámite de RUC y clave SOL', 'Configuración inicial de tributos'],
        pricingMode: 'FIXED',
        price: 180,
        unit: 'único',
        image: 'assets/servicios/servicio-05.jpg',
        isFeatured: false,
        isActive: true,
        createdAt: `${year}-01-06`,
      },
      {
        id: 6,
        name: 'Gestión de Planillas y PLAME',
        category: 'Laboral',
        description: 'Cálculo de remuneraciones, CTS, gratificaciones, AFP/ONP y presentación mensual del PLAME.',
        benefits: ['Cumplimiento laboral sin contingencias', 'Boletas de pago puntuales', 'Cálculo exacto de beneficios sociales'],
        features: ['Altas y bajas en T-Registro', 'Planilla mensual y boletas', 'Declaración PLAME y AFPnet'],
        pricingMode: 'FIXED',
        price: 280,
        unit: 'mes',
        image: 'assets/servicios/servicio-06.jpg',
        sliderImage: 'assets/servicios/slider-05.jpg',
        isFeatured: true,
        isActive: true,
        createdAt: `${year}-01-07`,
      },
      {
        id: 7,
        name: 'Auditoría Interna Contable',
        category: 'Auditoría',
        description: 'Revisión de procesos, controles internos y hallazgos para prevenir errores antes de una fiscalización.',
        benefits: ['Detección temprana de riesgos', 'Mejora de controles internos', 'Informe ejecutivo con plan de acción'],
        features: ['Evaluación de procesos contables', 'Revisión de sustentos documentarios', 'Informe de hallazgos y recomendaciones'],
        pricingMode: 'QUOTE',
        price: null,
        unit: 'cotización',
        image: 'assets/servicios/servicio-07.jpg',
        isFeatured: false,
        isActive: true,
        createdAt: `${year}-01-08`,
      },
      {
        id: 8,
        name: 'Cierre Contable Anual',
        category: 'Contabilidad',
        description: 'Ajustes de cierre, conciliación de cuentas, inventario y preparación de la declaración anual.',
        benefits: ['Cierre ordenado y auditable', 'Conciliación completa de saldos', 'Base sólida para la Renta Anual'],
        features: ['Análisis de cuentas contables', 'Asientos de ajuste y cierre', 'Balance de comprobación final'],
        pricingMode: 'FIXED',
        price: 900,
        unit: 'único',
        image: 'assets/servicios/servicio-08.jpg',
        isFeatured: false,
        isActive: true,
        createdAt: `${year}-01-08`,
      },
      {
        id: 9,
        name: 'Representación ante SUNAT',
        category: 'Tributario',
        description: 'Acompañamiento en requerimientos, esquelas, fiscalizaciones y descargos ante la administración tributaria.',
        benefits: ['Defensa técnica especializada', 'Reducción de contingencias fiscales', 'Seguimiento integral del expediente'],
        features: ['Atención de fiscalizaciones', 'Redacción de descargos y recursos', 'Mesa de partes virtual SUNAT'],
        pricingMode: 'QUOTE',
        price: null,
        unit: 'cotización',
        image: 'assets/servicios/servicio-09.jpg',
        isFeatured: false,
        isActive: true,
        createdAt: `${year}-01-10`,
      },
      {
        id: 10,
        name: 'Elaboración de Estados Financieros',
        category: 'Contabilidad',
        description: 'Estado de situación financiera, resultados, flujo de efectivo y notas listas para bancos o socios.',
        benefits: ['Presentación profesional para créditos', 'Cumplimiento con NIIF', 'Claridad sobre la salud financiera'],
        features: ['Estado de Situación Financiera', 'Estado de Resultados Integrales', 'Notas explicativas firmadas por CPC'],
        pricingMode: 'FIXED',
        price: 600,
        unit: 'único',
        image: 'assets/servicios/servicio-10.jpg',
        isFeatured: false,
        isActive: true,
        createdAt: `${year}-01-10`,
      },
      {
        id: 11,
        name: 'Outsourcing Contable para MYPE',
        category: 'Contabilidad',
        description: 'Tercerizamos tu área contable: registro diario, reportes mensuales y atención de consultas.',
        benefits: ['Ahorro frente a personal interno', 'Equipo multidisciplinario', 'Continuidad garantizada'],
        features: ['Contabilidad mensual completa', 'Declaraciones tributarias', 'Asesoría permanente por correo y WhatsApp'],
        pricingMode: 'FIXED',
        price: 400,
        unit: 'mes',
        image: 'assets/servicios/servicio-11.jpg',
        isFeatured: false,
        isActive: true,
        createdAt: `${year}-01-12`,
      },
      {
        id: 12,
        name: 'Control de Inventarios y Kardex',
        category: 'Contabilidad',
        description: 'Kardex valorizado, costeo de mercadería y conciliación entre almacén y contabilidad.',
        benefits: ['Control preciso de mermas y stock', 'Costo de ventas real', 'Cumplimiento de libros de inventario'],
        features: ['Kardex físico y valorizado', 'Métodos de valuación de existencias', 'Conciliación con contabilidad'],
        pricingMode: 'FIXED',
        price: 320,
        unit: 'mes',
        image: 'assets/servicios/servicio-12.jpg',
        isFeatured: false,
        isActive: true,
        createdAt: `${year}-01-12`,
      },
      {
        id: 13,
        name: 'Implementación de Facturación Electrónica',
        category: 'Tributario',
        description: 'Alta en SEE, configuración de PSE/OSE y capacitación para emitir boletas y facturas electrónicas.',
        benefits: ['Emisión sin errores desde el día 1', 'Cumplimiento normativo SUNAT', 'Capacitación al personal'],
        features: ['Configuración de certificado digital', 'Integración con SEE / PSE', 'Pruebas de emisión y notas de crédito'],
        pricingMode: 'FIXED',
        price: 220,
        unit: 'único',
        image: 'assets/servicios/servicio-13.jpg',
        isFeatured: false,
        isActive: true,
        createdAt: `${year}-01-14`,
      },
      {
        id: 14,
        name: 'PDT 621 y Declaraciones Mensuales',
        category: 'Tributario',
        description: 'Determinación de IGV, renta mensual y presentación puntual de los PDT de tu empresa.',
        benefits: ['Presentación sin atrasos', 'Cálculo exacto de IGV y Renta', 'Evita multas SUNAT'],
        features: ['PDT 621 mensual', 'Conciliación de crédito fiscal', 'Constancia de presentación'],
        pricingMode: 'FIXED',
        price: 250,
        unit: 'mes',
        image: 'assets/servicios/servicio-14.jpg',
        isFeatured: false,
        isActive: true,
        createdAt: `${year}-01-14`,
      },
      {
        id: 15,
        name: 'Declaración Anual del Impuesto a la Renta',
        category: 'Tributario',
        description: 'Formularios 710/706, arrastre de pérdidas, créditos y presentación anual ante SUNAT.',
        benefits: ['Determinación exacta del impuesto', 'Uso óptimo de créditos fiscales', 'Evita observaciones posteriores'],
        features: ['Revisión de gastos deducibles', 'Cálculo de adiciones y deducciones', 'Presentación de DJ Anual'],
        pricingMode: 'FIXED',
        price: 480,
        unit: 'único',
        image: 'assets/servicios/servicio-15.jpg',
        isFeatured: false,
        isActive: true,
        createdAt: `${year}-01-15`,
      },
      {
        id: 16,
        name: 'Asesoría Laboral y Contratos',
        category: 'Laboral',
        description: 'Contratos, altas T-Registro, liquidaciones y cumplimiento de obligaciones laborales.',
        benefits: ['Prevención de contingencias SUNAFIL', 'Contratos conformes a ley', 'Soporte en liquidaciones'],
        features: ['Elaboración de contratos laborales', 'Altas y bajas T-Registro', 'Cálculo de liquidaciones'],
        pricingMode: 'FIXED',
        price: 350,
        unit: 'mes',
        image: 'assets/servicios/servicio-16.jpg',
        isFeatured: false,
        isActive: true,
        createdAt: `${year}-01-16`,
      },
      {
        id: 17,
        name: 'Flujo de Caja y Presupuestos',
        category: 'Financiero',
        description: 'Proyección de ingresos y egresos, presupuestos anuales y control de liquidez para decisiones.',
        benefits: ['Visibilidad de liquidez futura', 'Control presupuestal', 'Soporte para decisiones gerenciales'],
        features: ['Flujo de caja proyectado', 'Presupuesto maestro anual', 'Análisis de desviaciones'],
        pricingMode: 'FIXED',
        price: 700,
        unit: 'único',
        image: 'assets/servicios/servicio-17.jpg',
        isFeatured: false,
        isActive: true,
        createdAt: `${year}-01-17`,
      },
      {
        id: 18,
        name: 'Consultoría NIIF',
        category: 'Contabilidad',
        description: 'Adopción y aplicación de Normas Internacionales de Información Financiera según tu sector.',
        benefits: ['Estados financieros comparables', 'Cumplimiento normativo internacional', 'Respaldo ante auditorías'],
        features: ['Diagnóstico NIIF', 'Políticas contables', 'Implementación y acompañamiento'],
        pricingMode: 'FIXED',
        price: 1200,
        unit: 'único',
        image: 'assets/servicios/servicio-18.jpg',
        isFeatured: false,
        isActive: true,
        createdAt: `${year}-01-18`,
      },
      {
        id: 19,
        name: 'Trámites SUNAT y Clave SOL',
        category: 'Tributario',
        description: 'Recuperación de clave SOL, casilla electrónica, fraccionamientos y trámites virtuales.',
        benefits: ['Gestión rápida sin colas', 'Resolución de bloqueos SOL', 'Fraccionamientos ordenados'],
        features: ['Recuperación de clave SOL', 'Gestión de fraccionamiento', 'Atención en mesa de partes virtual'],
        pricingMode: 'FIXED',
        price: 150,
        unit: 'único',
        image: 'assets/servicios/servicio-19.jpg',
        isFeatured: false,
        isActive: true,
        createdAt: `${year}-01-19`,
      },
      {
        id: 20,
        name: 'Liquidación de IGV',
        category: 'Tributario',
        description: 'Cruce de compras y ventas, crédito fiscal y determinación mensual del IGV a pagar o arrastrar.',
        benefits: ['Control exacto del crédito fiscal', 'Cruce sin diferencias', 'Declaración oportuna'],
        features: ['Validación de comprobantes', 'Determinación de IGV mensual', 'Reporte de saldo a favor'],
        pricingMode: 'FIXED',
        price: 200,
        unit: 'mes',
        image: 'assets/servicios/servicio-20.jpg',
        isFeatured: false,
        isActive: true,
        createdAt: `${year}-01-20`,
      },
      {
        id: 21,
        name: 'Auditoría Tributaria Preventiva',
        category: 'Auditoría',
        description: 'Simulación de fiscalización SUNAT, revisión de comprobantes y plan de corrección de contingencias.',
        benefits: ['Detección previa de reparos', 'Plan de subsanación voluntaria', 'Reducción de multas'],
        features: ['Simulación de fiscalización', 'Revisión muestral de comprobantes', 'Informe de contingencias'],
        pricingMode: 'FIXED',
        price: 1800,
        unit: 'único',
        image: 'assets/servicios/servicio-21.jpg',
        isFeatured: false,
        isActive: true,
        createdAt: `${year}-01-21`,
      },
      {
        id: 22,
        name: 'Capacitación Contable para tu equipo',
        category: 'Consultoría',
        description: 'Talleres prácticos de registros, comprobantes electrónicos y lectura de estados financieros.',
        benefits: ['Equipo administrativo capacitado', 'Menor tasa de errores operativos', 'Material práctico incluido'],
        features: ['Taller presencial o virtual', 'Casos prácticos del rubro', 'Certificado de participación'],
        pricingMode: 'FIXED',
        price: 450,
        unit: 'único',
        image: 'assets/servicios/servicio-22.jpg',
        isFeatured: false,
        isActive: true,
        createdAt: `${year}-01-22`,
      },
    ];

    const promotions = [
      {
        id: 1,
        name: 'Campaña Navideña — Cierre Contable 2026',
        description: 'Prepara tu cierre contable anual y declaración de renta con 20% de descuento contratando antes de fin de año.',
        image: 'assets/servicios/slider-01.jpg',
        discountType: 'PERCENTAGE',
        discountValue: 20,
        benefitText: '20% de descuento en Cierre Contable Anual',
        startDate: `${year}-12-01`,
        endDate: `${year}-12-31`,
        serviceIds: [8, 14],
        isActive: true,
        createdAt: `${year}-11-10`,
      },
      {
        id: 2,
        name: 'Impulso MYPE — Formaliza y Declara',
        description: 'Al constituir tu empresa con CNJ recibe tu primer mes de Gestión Tributaria SUNAT completamente gratis.',
        image: 'assets/servicios/slider-04.jpg',
        discountType: 'BENEFIT',
        discountValue: 350,
        benefitText: '1er mes de declaración SUNAT gratis',
        startDate: `${year}-01-01`,
        endDate: `${year}-12-31`,
        serviceIds: [4, 1],
        isActive: true,
        createdAt: `${year}-01-10`,
      },
      {
        id: 3,
        name: 'Pack Integral Contabilidad + Planillas',
        description: 'Ahorra S/ 120 mensuales al contratar Contabilidad Integral junto con Gestión de Planillas y PLAME.',
        image: 'assets/servicios/slider-02.jpg',
        discountType: 'FIXED',
        discountValue: 120,
        benefitText: 'S/ 120 de descuento mensual en el paquete',
        startDate: `${year}-10-01`,
        endDate: `${year}-12-31`,
        serviceIds: [2, 6],
        isActive: true,
        createdAt: `${year}-10-01`,
      },
    ];

    const clients = [
      {
        id: 1,
        fullName: 'Juan Pérez Morales',
        documentType: 'RUC',
        documentNumber: '10456789123',
        email: 'juan.perez@lospinos.pe',
        passwordHash: hashPassword('Cliente2026!'),
        phone: '987654321',
        company: 'Minimarket Los Pinos E.I.R.L.',
        address: 'Av. Los Pinos 420, San Martín de Porres, Lima',
        isActive: true,
        createdAt: `${year}-08-12`,
      },
      {
        id: 2,
        fullName: 'Ana Echevarría Castro',
        documentType: 'RUC',
        documentNumber: '20601234567',
        email: 'a.echevarria@constructoraechevarria.pe',
        phone: '984512369',
        company: 'Constructora Echevarría S.A.C.',
        address: 'Av. Javier Prado Este 1850, San Isidro, Lima',
        isActive: true,
        createdAt: `${year}-09-03`,
      },
      {
        id: 3,
        fullName: 'Carlos Mendoza Quispe',
        documentType: 'DNI',
        documentNumber: '44891230',
        email: 'carlos.mendoza@importacionescm.pe',
        phone: '991234567',
        company: 'Importaciones CM S.A.C.',
        address: 'Jr. Ucayali 315, Cercado de Lima',
        isActive: true,
        createdAt: `${year}-10-18`,
      },
    ];

    const requests = [
      {
        id: 1,
        referenceCode: `SOL-${year}-0001`,
        clientId: 1,
        requestType: 'CONTRATACION',
        status: 'Contratado',
        items: [
          { serviceId: 2, name: 'Contabilidad Integral y Libros Electrónicos', pricingMode: 'FIXED', unitPrice: 500, quantity: 1 },
          { serviceId: 1, name: 'Gestión y Declaración Tributaria SUNAT', pricingMode: 'FIXED', unitPrice: 350, quantity: 1 },
        ],
        totalEstimated: 850,
        clientNotes: 'Requerimos ordenamiento mensual de libros electrónicos y declaraciones PDT 621.',
        internalNotes: 'Cliente recurrente, contrato firmado y activo.',
        statusHistory: [
          { status: 'Pendiente', date: `${year}-06-10`, note: 'Solicitud registrada desde la web.' },
          { status: 'Contratado', date: `${year}-06-12`, note: 'Contrato confirmado por el cliente.' },
        ],
        contractedAt: `${year}-06-12`,
        createdAt: `${year}-06-10`,
      },
      {
        id: 2,
        referenceCode: `SOL-${year}-0002`,
        clientId: 2,
        requestType: 'CONTRATACION',
        status: 'Contratado',
        items: [
          { serviceId: 3, name: 'Asesoría Financiera y Planificación Fiscal', pricingMode: 'FIXED', unitPrice: 800, quantity: 1 },
          { serviceId: 6, name: 'Planillas y PLAME', pricingMode: 'FIXED', unitPrice: 280, quantity: 1 },
        ],
        totalEstimated: 1080,
        clientNotes: 'Necesitamos planificación tributaria para proyectos de obra y gestión de 12 trabajadores.',
        internalNotes: 'Asignado al equipo tributario senior.',
        statusHistory: [
          { status: 'Pendiente', date: `${year}-07-04`, note: 'Solicitud recibida.' },
          { status: 'Contratado', date: `${year}-07-06`, note: 'Servicio contratado y en ejecución.' },
        ],
        contractedAt: `${year}-07-06`,
        createdAt: `${year}-07-04`,
      },
      {
        id: 3,
        referenceCode: `SOL-${year}-0003`,
        clientId: 3,
        requestType: 'CONTRATACION',
        status: 'Contratado',
        items: [
          { serviceId: 4, name: 'Constitución de Empresas', pricingMode: 'FIXED', unitPrice: 650, quantity: 1 },
          { serviceId: 1, name: 'Gestión y Declaración Tributaria SUNAT', pricingMode: 'FIXED', unitPrice: 350, quantity: 1 },
        ],
        totalEstimated: 1000,
        clientNotes: 'Constitución de nueva razón social y gestión tributaria inicial.',
        internalNotes: 'Proceso completado satisfactoriamente.',
        statusHistory: [
          { status: 'Pendiente', date: `${year}-08-08`, note: 'Solicitud registrada.' },
          { status: 'Contratado', date: `${year}-08-10`, note: 'Confirmado con adelanto.' },
        ],
        contractedAt: `${year}-08-10`,
        createdAt: `${year}-08-08`,
      },
      {
        id: 4,
        referenceCode: `SOL-${year}-0004`,
        clientId: 2,
        requestType: 'CONTRATACION',
        status: 'Contratado',
        items: [
          { serviceId: 21, name: 'Auditoría Tributaria Preventiva', pricingMode: 'FIXED', unitPrice: 1800, quantity: 1 },
          { serviceId: 2, name: 'Contabilidad Integral y Libros Electrónicos', pricingMode: 'FIXED', unitPrice: 500, quantity: 1 },
        ],
        totalEstimated: 2300,
        clientNotes: 'Auditoría preventiva previa a cierre de obra.',
        internalNotes: 'Ejecutado y entregado.',
        statusHistory: [
          { status: 'Pendiente', date: `${year}-09-05`, note: 'Solicitud recibida.' },
          { status: 'Contratado', date: `${year}-09-08`, note: 'Aprobado por gerencia.' },
        ],
        contractedAt: `${year}-09-08`,
        createdAt: `${year}-09-05`,
      },
      {
        id: 5,
        referenceCode: `SOL-${year}-0005`,
        clientId: 1,
        requestType: 'CONTRATACION',
        status: 'Contratado',
        items: [
          { serviceId: 18, name: 'Consultoría NIIF', pricingMode: 'FIXED', unitPrice: 1200, quantity: 1 },
          { serviceId: 1, name: 'Gestión y Declaración Tributaria SUNAT', pricingMode: 'FIXED', unitPrice: 350, quantity: 1 },
        ],
        totalEstimated: 1550,
        clientNotes: 'Adecuación de estados financieros a NIIF para financiamiento bancario.',
        internalNotes: 'Entregado y validado.',
        statusHistory: [
          { status: 'Pendiente', date: `${year}-10-12`, note: 'Solicitud registrada.' },
          { status: 'Contratado', date: `${year}-10-15`, note: 'Contratado.' },
        ],
        contractedAt: `${year}-10-15`,
        createdAt: `${year}-10-12`,
      },
      {
        id: 6,
        referenceCode: `SOL-${year}-0006`,
        clientId: 3,
        requestType: 'CONTRATACION',
        status: 'Contratado',
        items: [
          { serviceId: 8, name: 'Cierre Contable Anual', pricingMode: 'FIXED', unitPrice: 900, quantity: 1 },
          { serviceId: 15, name: 'Declaración Anual del Impuesto a la Renta', pricingMode: 'FIXED', unitPrice: 480, quantity: 1 },
          { serviceId: 2, name: 'Contabilidad Integral y Libros Electrónicos', pricingMode: 'FIXED', unitPrice: 500, quantity: 1 },
        ],
        totalEstimated: 1880,
        clientNotes: 'Paquete de cierre contable anual y renta.',
        internalNotes: 'Campaña navideña aplicada.',
        statusHistory: [
          { status: 'Pendiente', date: `${year}-11-18`, note: 'Solicitud registrada.' },
          { status: 'Contratado', date: `${year}-11-20`, note: 'Confirmado y pagado.' },
        ],
        contractedAt: `${year}-11-20`,
        createdAt: `${year}-11-18`,
      },
      {
        id: 7,
        referenceCode: `SOL-${year}-0007`,
        clientId: 1,
        requestType: 'COTIZACION',
        status: 'Pendiente',
        items: [
          { serviceId: 7, name: 'Auditoría Interna Contable', pricingMode: 'QUOTE', unitPrice: null, quantity: 1 },
        ],
        totalEstimated: 0,
        clientNotes: 'Deseamos cotizar una auditoría preventiva antes del cierre anual.',
        internalNotes: '',
        statusHistory: [
          { status: 'Pendiente', date: formatDateISO(today), note: 'Solicitud enviada desde catálogo de servicios.' },
        ],
        contractedAt: null,
        createdAt: formatDateISO(today),
      },
    ];

    const receipts = [
      {
        id: 1,
        requestId: 1,
        referenceCode: `SOL-${year}-0001`,
        clientId: 1,
        amount: 850,
        paymentDate: `${year}-06-13`,
        fileName: 'comprobante-lospinos-jun.pdf',
        mimeType: 'application/pdf',
        fileSize: 124500,
        fileDataUrl: '',
        status: 'Validado',
        validationNotes: 'Transferencia BCP verificada.',
        validatedAt: `${year}-06-13`,
        createdAt: `${year}-06-13`,
      },
      {
        id: 2,
        requestId: 2,
        referenceCode: `SOL-${year}-0002`,
        clientId: 2,
        amount: 1080,
        paymentDate: `${year}-07-07`,
        fileName: 'voucher-echevarria-jul.png',
        mimeType: 'image/png',
        fileSize: 98400,
        fileDataUrl: '',
        status: 'Validado',
        validationNotes: 'Abono BBVA confirmado.',
        validatedAt: `${year}-07-07`,
        createdAt: `${year}-07-07`,
      },
      {
        id: 3,
        requestId: 3,
        referenceCode: `SOL-${year}-0003`,
        clientId: 3,
        amount: 1000,
        paymentDate: `${year}-08-11`,
        fileName: 'comprobante-cm-ago.jpg',
        mimeType: 'image/jpeg',
        fileSize: 156200,
        fileDataUrl: '',
        status: 'Validado',
        validationNotes: 'Pago íntegro validado.',
        validatedAt: `${year}-08-11`,
        createdAt: `${year}-08-11`,
      },
      {
        id: 4,
        requestId: 4,
        referenceCode: `SOL-${year}-0004`,
        clientId: 2,
        amount: 2300,
        paymentDate: `${year}-09-09`,
        fileName: 'comprobante-echevarria-sep.pdf',
        mimeType: 'application/pdf',
        fileSize: 142000,
        fileDataUrl: '',
        status: 'Validado',
        validationNotes: 'Transferencia interbancaria confirmada.',
        validatedAt: `${year}-09-09`,
        createdAt: `${year}-09-09`,
      },
      {
        id: 5,
        requestId: 5,
        referenceCode: `SOL-${year}-0005`,
        clientId: 1,
        amount: 1550,
        paymentDate: `${year}-10-16`,
        fileName: 'voucher-lospinos-oct.png',
        mimeType: 'image/png',
        fileSize: 110500,
        fileDataUrl: '',
        status: 'Validado',
        validationNotes: 'Abono verificado.',
        validatedAt: `${year}-10-16`,
        createdAt: `${year}-10-16`,
      },
      {
        id: 6,
        requestId: 6,
        referenceCode: `SOL-${year}-0006`,
        clientId: 3,
        amount: 1880,
        paymentDate: `${year}-11-21`,
        fileName: 'comprobante-cm-nov.pdf',
        mimeType: 'application/pdf',
        fileSize: 135800,
        fileDataUrl: '',
        status: 'Validado',
        validationNotes: 'Pago total validado.',
        validatedAt: `${year}-11-21`,
        createdAt: `${year}-11-21`,
      },
    ];

    const expenses = [
      { id: 1, description: 'Licencias de software contable y nube', category: 'Tecnología', amount: 320, expenseDate: `${year}-06-15`, notes: 'Renovación mensual', createdAt: `${year}-06-15` },
      { id: 2, description: 'Alquiler y servicios de oficina San Isidro', category: 'Infraestructura', amount: 550, expenseDate: `${year}-07-05`, notes: 'Cuota mensual', createdAt: `${year}-07-05` },
      { id: 3, description: 'Suscripción sistemas SUNAT y firma digital', category: 'Tecnología', amount: 290, expenseDate: `${year}-08-12`, notes: 'Certificados anuales', createdAt: `${year}-08-12` },
      { id: 4, description: 'Alquiler y mantenimiento de oficina', category: 'Infraestructura', amount: 550, expenseDate: `${year}-09-05`, notes: 'Cuota mensual', createdAt: `${year}-09-05` },
      { id: 5, description: 'Capacitación actualización tributaria SUNAT', category: 'Capacitación', amount: 420, expenseDate: `${year}-10-18`, notes: 'Taller equipo contable', createdAt: `${year}-10-18` },
      { id: 6, description: 'Publicidad digital y papelería corporativa', category: 'Marketing', amount: 380, expenseDate: `${year}-11-10`, notes: 'Campaña cierre anual', createdAt: `${year}-11-10` },
    ];

    return {
      users: [
        {
          id: 1,
          fullName: 'Administrador CNJ',
          email: 'admin@cnjcontable.pe',
          passwordHash: hashPassword('Admin2026!'),
          role: 'ADMIN',
          isActive: true,
          createdAt: `${year}-01-01`,
        },
      ],
      services,
      promotions,
      clients,
      requests,
      receipts,
      expenses,
      auditLogs: [
        {
          id: 1,
          userEmail: 'admin@cnjcontable.pe',
          action: 'INIT',
          entity: 'system',
          entityId: 0,
          details: 'Inicialización de datos base del estudio contable.',
          createdAt: formatDateISO(today),
        },
      ],
    };
  }

  function loadDB() {
    try {
      const raw = localStorage.getItem(DB_KEY);
      if (!raw) {
        const seed = createSeedData();
        localStorage.setItem(DB_KEY, JSON.stringify(seed));
        return seed;
      }
      const parsed = JSON.parse(raw);
      // Ajusta la fecha de inicio de la campaña navideña base al 1 de diciembre
      if (parsed && Array.isArray(parsed.promotions)) {
        const year = new Date().getFullYear();
        const xmas = parsed.promotions.find((p) => p.id === 1 && p.startDate === `${year}-11-15`);
        if (xmas) {
          xmas.startDate = `${year}-12-01`;
          localStorage.setItem(DB_KEY, JSON.stringify(parsed));
        }
      }
      return parsed;
    } catch (error) {
      const seed = createSeedData();
      return seed;
    }
  }

  function saveDB(db) {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  }

  function nextId(collection) {
    if (!collection || !collection.length) return 1;
    return Math.max.apply(null, collection.map((item) => Number(item.id) || 0)) + 1;
  }

  function logAudit(db, action, entity, entityId, details) {
    const session = getSession();
    db.auditLogs = db.auditLogs || [];
    db.auditLogs.unshift({
      id: nextId(db.auditLogs),
      userEmail: session ? session.email : 'public',
      action,
      entity,
      entityId,
      details,
      createdAt: new Date().toISOString(),
    });
    if (db.auditLogs.length > 200) db.auditLogs.length = 200;
  }

  // --- Autenticación ---
  function login(email, password) {
    const db = loadDB();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const user = db.users.find((u) => u.email.toLowerCase() === cleanEmail && u.isActive);
    if (!user || user.passwordHash !== hashPassword(password)) {
      return { ok: false, message: 'Credenciales inválidas. Verifica tu correo y contraseña.' };
    }
    const session = {
      userId: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      loggedAt: new Date().toISOString(),
    };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    logAudit(db, 'LOGIN', 'users', user.id, 'Inicio de sesión administrativo.');
    saveDB(db);
    return { ok: true, session };
  }

  function logout() {
    sessionStorage.removeItem(SESSION_KEY);
  }

  function getSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function requireAdmin(loginUrl) {
    const session = getSession();
    if (!session) {
      window.location.href = loginUrl || 'admin-login.html';
      return null;
    }
    return session;
  }

  // --- Autenticación y registro de clientes (sitio público) ---
  function getClientSession() {
    try {
      const raw = sessionStorage.getItem(CLIENT_SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function logoutClient() {
    sessionStorage.removeItem(CLIENT_SESSION_KEY);
  }

  function registerClientAccount(data) {
    const db = loadDB();
    const cleanEmail = String(data.email || '').trim().toLowerCase();
    if (!cleanEmail || !data.fullName || !data.password || data.password.length < 6) {
      return { ok: false, message: 'Completa tus datos y usa una contraseña de al menos 6 caracteres.' };
    }
    const existing = db.clients.find((c) => c.email.toLowerCase() === cleanEmail);
    if (existing && existing.passwordHash) {
      return { ok: false, message: 'Ya existe una cuenta registrada con este correo. Inicia sesión.' };
    }

    let client;
    if (existing) {
      existing.fullName = data.fullName.trim();
      existing.phone = data.phone || existing.phone;
      existing.documentNumber = data.documentNumber || existing.documentNumber;
      existing.company = data.company || existing.company;
      existing.passwordHash = hashPassword(data.password);
      client = existing;
    } else {
      client = {
        id: nextId(db.clients),
        fullName: data.fullName.trim(),
        documentType: (data.documentNumber || '').length === 11 ? 'RUC' : 'DNI',
        documentNumber: (data.documentNumber || '').trim(),
        email: cleanEmail,
        passwordHash: hashPassword(data.password),
        phone: (data.phone || '').trim(),
        company: (data.company || '').trim(),
        address: '',
        isActive: true,
        createdAt: formatDateISO(new Date()),
      };
      db.clients.push(client);
    }

    logAudit(db, 'REGISTER_CLIENT', 'clients', client.id, `Cliente registrado desde web: ${client.fullName}`);
    saveDB(db);

    const session = {
      id: client.id,
      fullName: client.fullName,
      email: client.email,
      phone: client.phone,
      documentNumber: client.documentNumber,
      company: client.company,
    };
    sessionStorage.setItem(CLIENT_SESSION_KEY, JSON.stringify(session));
    return { ok: true, client: session };
  }

  function loginClient(email, password) {
    const db = loadDB();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const client = db.clients.find((c) => c.email.toLowerCase() === cleanEmail && c.isActive);
    if (!client || !client.passwordHash || client.passwordHash !== hashPassword(password)) {
      return { ok: false, message: 'Correo o contraseña incorrectos.' };
    }
    const session = {
      id: client.id,
      fullName: client.fullName,
      email: client.email,
      phone: client.phone,
      documentNumber: client.documentNumber,
      company: client.company,
    };
    sessionStorage.setItem(CLIENT_SESSION_KEY, JSON.stringify(session));
    return { ok: true, client: session };
  }

  // --- Servicios ---
  function getServices(onlyActive) {
    const db = loadDB();
    return onlyActive ? db.services.filter((s) => s.isActive) : db.services.slice();
  }

  function saveService(serviceData) {
    const db = loadDB();
    // Normaliza el porcentaje de descuento entre 0 y 100
    const discountPercent =
      serviceData.pricingMode === 'FIXED'
        ? Math.min(100, Math.max(0, Number(serviceData.discountPercent || 0)))
        : 0;
    const normalized = Object.assign({}, serviceData, { discountPercent });

    if (normalized.id) {
      const idx = db.services.findIndex((s) => s.id === Number(normalized.id));
      if (idx === -1) return { ok: false, message: 'Servicio no encontrado.' };
      db.services[idx] = Object.assign({}, db.services[idx], normalized, { id: Number(normalized.id) });
      logAudit(db, 'UPDATE', 'services', normalized.id, `Servicio actualizado: ${normalized.name}`);
    } else {
      const newService = Object.assign(
        {
          id: nextId(db.services),
          isActive: true,
          isFeatured: false,
          discountPercent: 0,
          benefits: [],
          features: [],
          image: 'assets/servicios/servicio-01.jpg',
          createdAt: formatDateISO(new Date()),
        },
        normalized
      );
      db.services.push(newService);
      logAudit(db, 'CREATE', 'services', newService.id, `Servicio creado: ${newService.name}`);
    }
    saveDB(db);
    return { ok: true };
  }

  function toggleServiceStatus(serviceId) {
    const db = loadDB();
    const svc = db.services.find((s) => s.id === Number(serviceId));
    if (!svc) return { ok: false };
    svc.isActive = !svc.isActive;
    logAudit(db, 'TOGGLE_STATUS', 'services', svc.id, `Estado cambiado a ${svc.isActive ? 'Activo' : 'Inactivo'}`);
    saveDB(db);
    return { ok: true, isActive: svc.isActive };
  }

  // --- Promociones ---
  function getPromotions(onlyActiveAndValid) {
    const db = loadDB();
    if (!onlyActiveAndValid) return db.promotions.slice();
    const todayStr = formatDateISO(new Date());
    return db.promotions.filter((p) => p.isActive && p.startDate <= todayStr && p.endDate >= todayStr);
  }

  // Calcula el precio efectivo de un servicio considerando su descuento propio y las campañas vigentes
  function getEffectiveServicePricing(service) {
    const basePrice = Number((service && service.price) || 0);
    if (!service || service.pricingMode === 'QUOTE' || basePrice <= 0) {
      return {
        basePrice,
        finalPrice: basePrice,
        discountPercent: 0,
        discountAmount: 0,
        campaign: null,
      };
    }

    const ownPercent = Math.min(100, Math.max(0, Number(service.discountPercent || 0)));
    let bestPrice = Math.round(basePrice * (1 - ownPercent / 100) * 100) / 100;
    let bestCampaign = null;

    const activePromos = getPromotions(true);
    activePromos.forEach((promo) => {
      const ids = Array.isArray(promo.serviceIds) ? promo.serviceIds.map(Number) : [];
      if (!ids.includes(Number(service.id))) return;

      let candidate = basePrice;
      if (promo.discountType === 'PERCENTAGE') {
        const pct = Math.min(100, Math.max(0, Number(promo.discountValue || 0)));
        candidate = Math.round(basePrice * (1 - pct / 100) * 100) / 100;
      } else if (promo.discountType === 'FIXED') {
        const off = Math.max(0, Number(promo.discountValue || 0));
        candidate = Math.round(Math.max(0, basePrice - off) * 100) / 100;
      } else {
        return;
      }

      if (candidate < bestPrice) {
        bestPrice = candidate;
        bestCampaign = promo;
      }
    });

    const discountAmount = Math.round(Math.max(0, basePrice - bestPrice) * 100) / 100;
    const discountPercent =
      discountAmount > 0 ? Math.round((discountAmount / basePrice) * 100) : 0;

    return {
      basePrice,
      finalPrice: bestPrice,
      discountPercent,
      discountAmount,
      campaign: bestCampaign,
    };
  }

  function savePromotion(promoData) {
    const db = loadDB();
    if (promoData.id) {
      const idx = db.promotions.findIndex((p) => p.id === Number(promoData.id));
      if (idx === -1) return { ok: false };
      db.promotions[idx] = Object.assign({}, db.promotions[idx], promoData, { id: Number(promoData.id) });
      logAudit(db, 'UPDATE', 'promotions', promoData.id, `Promoción actualizada: ${promoData.name}`);
    } else {
      const newPromo = Object.assign(
        {
          id: nextId(db.promotions),
          isActive: true,
          serviceIds: [],
          image: 'assets/servicios/slider-01.jpg',
          createdAt: formatDateISO(new Date()),
        },
        promoData
      );
      db.promotions.push(newPromo);
      logAudit(db, 'CREATE', 'promotions', newPromo.id, `Promoción creada: ${newPromo.name}`);
    }
    saveDB(db);
    return { ok: true };
  }

  function togglePromotionStatus(promoId) {
    const db = loadDB();
    const promo = db.promotions.find((p) => p.id === Number(promoId));
    if (!promo) return { ok: false };
    promo.isActive = !promo.isActive;
    logAudit(db, 'TOGGLE_STATUS', 'promotions', promo.id, `Promoción ${promo.isActive ? 'activada' : 'desactivada'}`);
    saveDB(db);
    return { ok: true };
  }

  // --- Clientes ---
  function getClients() {
    return loadDB().clients.slice();
  }

  function saveClient(clientData) {
    const db = loadDB();
    if (clientData.id) {
      const idx = db.clients.findIndex((c) => c.id === Number(clientData.id));
      if (idx === -1) return { ok: false };
      db.clients[idx] = Object.assign({}, db.clients[idx], clientData, { id: Number(clientData.id) });
      logAudit(db, 'UPDATE', 'clients', clientData.id, `Cliente actualizado: ${clientData.fullName}`);
      saveDB(db);
      return { ok: true, client: db.clients[idx] };
    }
    const newClient = Object.assign(
      {
        id: nextId(db.clients),
        isActive: true,
        address: '',
        company: '',
        documentType: 'DNI',
        documentNumber: '',
        createdAt: formatDateISO(new Date()),
      },
      clientData
    );
    db.clients.push(newClient);
    logAudit(db, 'CREATE', 'clients', newClient.id, `Cliente registrado: ${newClient.fullName}`);
    saveDB(db);
    return { ok: true, client: newClient };
  }

  function findOrCreateClient(db, clientInfo) {
    const cleanEmail = String(clientInfo.email || '').trim().toLowerCase();
    let client = db.clients.find((c) => c.email.toLowerCase() === cleanEmail);
    if (!client) {
      client = {
        id: nextId(db.clients),
        fullName: clientInfo.fullName,
        documentType: clientInfo.documentType || 'DNI',
        documentNumber: clientInfo.documentNumber || '',
        email: cleanEmail,
        phone: clientInfo.phone || '',
        company: clientInfo.company || '',
        address: clientInfo.address || '',
        isActive: true,
        createdAt: formatDateISO(new Date()),
      };
      db.clients.push(client);
    } else {
      client.phone = clientInfo.phone || client.phone;
      client.company = clientInfo.company || client.company;
      if (clientInfo.documentNumber) {
        client.documentType = clientInfo.documentType || client.documentType;
        client.documentNumber = clientInfo.documentNumber;
      }
    }
    return client;
  }

  // --- Solicitudes ---
  function getRequests() {
    return loadDB().requests.slice();
  }

  function createRequest(payload) {
    const db = loadDB();
    const client = findOrCreateClient(db, payload.client);
    const id = nextId(db.requests);
    const year = new Date().getFullYear();
    const referenceCode = `SOL-${year}-${String(id).padStart(4, '0')}`;
    const rawItems = Array.isArray(payload.items) && payload.items.length
      ? payload.items
      : (payload.serviceIds || []).map((sid) => ({ serviceId: sid, quantity: 1 }));

    const items = rawItems.map((entry) => {
      const svc = db.services.find((s) => s.id === Number(entry.serviceId));
      const qty = Math.max(1, Number(entry.quantity) || 1);
      return svc
        ? {
            serviceId: svc.id,
            name: svc.name,
            pricingMode: svc.pricingMode,
            unitPrice: svc.pricingMode === 'FIXED' ? Number(svc.price) : null,
            quantity: qty,
          }
        : { serviceId: 0, name: 'Consulta general', pricingMode: 'QUOTE', unitPrice: null, quantity: qty };
    });

    const totalEstimated = items.reduce((sum, item) => sum + (item.unitPrice ? item.unitPrice * item.quantity : 0), 0);
    const todayStr = formatDateISO(new Date());
    const initialStatus = payload.status || 'Pendiente';

    const newReq = {
      id,
      referenceCode,
      clientId: client.id,
      requestType: payload.requestType || 'COTIZACION',
      status: initialStatus,
      items,
      totalEstimated,
      clientNotes: payload.clientNotes || '',
      internalNotes: '',
      statusHistory: [{ status: initialStatus, date: todayStr, note: 'Solicitud registrada desde el sitio web.' }],
      contractedAt: initialStatus === 'Contratado' ? todayStr : null,
      createdAt: todayStr,
    };

    db.requests.unshift(newReq);
    logAudit(db, 'CREATE', 'requests', newReq.id, `Nueva solicitud ${referenceCode} de ${client.fullName}`);
    saveDB(db);
    return { ok: true, request: newReq };
  }

  function updateRequest(requestId, updates) {
    const db = loadDB();
    const req = db.requests.find((r) => r.id === Number(requestId));
    if (!req) return { ok: false };
    const prevStatus = req.status;
    if (typeof updates.internalNotes === 'string') {
      req.internalNotes = updates.internalNotes;
    }
    if (updates.status && updates.status !== prevStatus) {
      req.status = updates.status;
      const todayStr = formatDateISO(new Date());
      req.statusHistory = req.statusHistory || [];
      req.statusHistory.push({
        status: updates.status,
        date: todayStr,
        note: updates.statusNote || `Estado actualizado de ${prevStatus} a ${updates.status}.`,
      });
      if (updates.status === 'Contratado' && !req.contractedAt) {
        req.contractedAt = todayStr;
      }
      logAudit(db, 'STATUS_CHANGE', 'requests', req.id, `${req.referenceCode}: ${prevStatus} -> ${updates.status}`);
    }
    saveDB(db);
    return { ok: true, request: req };
  }

  // --- Comprobantes de pago ---
  function getReceipts() {
    return loadDB().receipts.slice();
  }

  function createReceipt(payload) {
    const db = loadDB();
    let request = null;
    if (payload.referenceCode) {
      request = db.requests.find((r) => r.referenceCode.toUpperCase() === String(payload.referenceCode).trim().toUpperCase());
    }
    let clientId = payload.clientId ? Number(payload.clientId) : request ? request.clientId : null;
    if (!clientId && payload.client) {
      const client = findOrCreateClient(db, payload.client);
      clientId = client.id;
    }

    const newReceipt = {
      id: nextId(db.receipts),
      requestId: request ? request.id : null,
      referenceCode: payload.referenceCode || (request ? request.referenceCode : 'SIN-REF'),
      clientId,
      amount: Number(payload.amount) || 0,
      paymentDate: payload.paymentDate || formatDateISO(new Date()),
      fileName: payload.fileName || 'comprobante',
      mimeType: payload.mimeType || '',
      fileSize: Number(payload.fileSize) || 0,
      fileDataUrl: payload.fileDataUrl || '',
      status: payload.status || 'Pendiente de validación',
      validationNotes: payload.validationNotes || '',
      validatedAt: payload.status === 'Validado' ? formatDateISO(new Date()) : null,
      createdAt: formatDateISO(new Date()),
    };

    db.receipts.unshift(newReceipt);
    logAudit(db, 'CREATE', 'receipts', newReceipt.id, `Comprobante registrado (${newReceipt.referenceCode}) por S/ ${newReceipt.amount}`);
    saveDB(db);
    return { ok: true, receipt: newReceipt };
  }

  function updateReceiptStatus(receiptId, status, validationNotes) {
    const db = loadDB();
    const rec = db.receipts.find((r) => r.id === Number(receiptId));
    if (!rec) return { ok: false };
    rec.status = status;
    rec.validationNotes = validationNotes || rec.validationNotes;
    if (status === 'Validado') {
      rec.validatedAt = formatDateISO(new Date());
    }
    logAudit(db, 'VALIDATE', 'receipts', rec.id, `Comprobante #${rec.id} marcado como ${status}`);
    saveDB(db);
    return { ok: true, receipt: rec };
  }

  // --- Gastos ---
  function getExpenses() {
    return loadDB().expenses.slice();
  }

  function saveExpense(expenseData) {
    const db = loadDB();
    const newExp = {
      id: nextId(db.expenses),
      description: expenseData.description,
      category: expenseData.category || 'Operativo',
      amount: Number(expenseData.amount) || 0,
      expenseDate: expenseData.expenseDate || formatDateISO(new Date()),
      notes: expenseData.notes || '',
      createdAt: formatDateISO(new Date()),
    };
    db.expenses.unshift(newExp);
    logAudit(db, 'CREATE', 'expenses', newExp.id, `Gasto registrado: ${newExp.description} (S/ ${newExp.amount})`);
    saveDB(db);
    return { ok: true, expense: newExp };
  }

  // --- Lista de solicitud de servicios (Carrito adaptado) ---
  function getCart() {
    try {
      const raw = localStorage.getItem(CART_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function saveCart(ids) {
    localStorage.setItem(CART_KEY, JSON.stringify(ids));
    window.dispatchEvent(new CustomEvent('cnj:cart-updated', { detail: { count: ids.length } }));
  }

  function addToCart(serviceId) {
    const cart = getCart();
    const id = Number(serviceId);
    if (!cart.includes(id)) {
      cart.push(id);
      saveCart(cart);
      return true;
    }
    return false;
  }

  function removeFromCart(serviceId) {
    const id = Number(serviceId);
    const cart = getCart().filter((item) => item !== id);
    saveCart(cart);
  }

  function clearCart() {
    saveCart([]);
  }

  // --- Validación de archivos adjuntos ---
  function validateReceiptFile(file) {
    const allowedTypes = ['image/jpeg', 'image/png', 'application/pdf'];
    const maxBytes = 2 * 1024 * 1024; // 2 MB
    if (!file) return { ok: false, message: 'Selecciona un archivo de comprobante.' };
    if (!allowedTypes.includes(file.type)) {
      return { ok: false, message: 'Formato no permitido. Solo se aceptan archivos JPG, PNG o PDF.' };
    }
    if (file.size > maxBytes) {
      return { ok: false, message: 'El archivo excede el tamaño máximo permitido de 2 MB.' };
    }
    return { ok: true };
  }

  global.CNJStore = {
    loadDB,
    formatDateISO,
    login,
    logout,
    getSession,
    requireAdmin,
    registerClientAccount,
    loginClient,
    getClientSession,
    logoutClient,
    getServices,
    saveService,
    toggleServiceStatus,
    getPromotions,
    getEffectiveServicePricing,
    savePromotion,
    togglePromotionStatus,
    getClients,
    saveClient,
    getRequests,
    createRequest,
    updateRequest,
    getReceipts,
    createReceipt,
    updateReceiptStatus,
    getExpenses,
    saveExpense,
    getCart,
    addToCart,
    removeFromCart,
    clearCart,
    validateReceiptFile,
  };
})(window);
