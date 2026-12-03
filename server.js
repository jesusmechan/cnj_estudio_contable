/**
 * Servidor backend ligero en Node.js para CNJ - Integridad Contable.
 * Sirve el sitio estático y expone el endpoint POST /api/chat usando
 * GEMINI_API_KEY y GEMINI_MODEL exclusivamente desde el backend.
 */

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

// Carga manual del archivo .env sin requerir dependencias externas
function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  content.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) return;
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && !(key in process.env)) {
      process.env[key] = value;
    }
  });
}

loadEnvFile(path.join(__dirname, '.env'));

const PORT = Number(process.env.PORT || 3000);
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const GEMINI_MODEL = (process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite').trim();
const MP_PUBLIC_KEY = (process.env.MP_PUBLIC_KEY || '').trim();
const MP_ACCESS_TOKEN = (process.env.MP_ACCESS_TOKEN || '').trim();
const ROOT_DIR = __dirname;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.pdf': 'application/pdf',
  '.woff2': 'font/woff2',
};

// Construye las instrucciones del sistema para orientar el chatbot a la adquisición de servicios
function buildSystemPrompt(catalog) {
  const catalogSummary = catalog
    .map((item) => {
      const price = Number(item.price || 0);
      const discount = Number(item.discountPercent || 0);
      const finalPrice =
        discount > 0 ? Math.round(price * (1 - discount / 100) * 100) / 100 : price;
      const discountText = discount > 0 ? ` (descuento ${discount}%, final S/ ${finalPrice})` : '';
      return `- ID ${item.id}: ${item.name} | Categoría: ${item.category} | Precio: S/ ${price}/${item.unit || 'mes'}${discountText} | ${item.description || ''}`;
    })
    .join('\n');

  return [
    'Eres el Asesor Virtual comercial de "CNJ - Integridad Contable", un estudio contable en Perú orientado a micro, pequeñas y medianas empresas (MYPE).',
    'Tu objetivo principal es ayudar al visitante a encontrar el servicio contable, tributario, laboral, financiero, societario o de auditoría ideal para su necesidad y guiarlo a adquirirlo agregándolo al carrito de servicios.',
    'Reglas de respuesta:',
    '1. Responde siempre en español neutro latinoamericano, con tono profesional, cálido, claro y orientado a la conversión.',
    '2. Sé conciso (máximo 2 a 4 oraciones en el campo "reply").',
    '3. Recomienda únicamente servicios que existan en el catálogo proporcionado, usando sus IDs numéricos exactos en "recommendedServiceIds" (máximo 3 servicios por turno).',
    '4. Si el usuario pregunta por precios, promociones o cómo contratar, indícale que puede hacer clic en "Agregar al carrito" en cualquiera de las tarjetas recomendadas y luego finalizar su solicitud.',
    '5. Incluye entre 2 y 3 sugerencias breves en "quickReplies" para continuar la conversación.',
    '6. Devuelve EXCLUSIVAMENTE un objeto JSON válido con la estructura exacta:',
    '{"reply":"...","recommendedServiceIds":[1,2],"quickReplies":["...","..."]}',
    '',
    'Catálogo de servicios disponibles:',
    catalogSummary || '(Sin servicios cargados)',
  ].join('\n');
}

// Respaldo local inteligente si la API externa de Gemini no responde
function buildFallbackResponse(message, catalog) {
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
    tokens.forEach((token) => {
      if (haystack.includes(token)) score += 2;
    });
    if (normalized.includes('sunat') || normalized.includes('impuesto') || normalized.includes('declar')) {
      if (haystack.includes('sunat') || haystack.includes('tributar')) score += 3;
    }
    if (normalized.includes('planilla') || normalized.includes('plame') || normalized.includes('trabajador')) {
      if (haystack.includes('planilla') || haystack.includes('laboral')) score += 3;
    }
    if (normalized.includes('constitu') || normalized.includes('empresa') || normalized.includes('ruc')) {
      if (haystack.includes('constitu') || haystack.includes('societario')) score += 3;
    }
    if (normalized.includes('auditor')) {
      if (haystack.includes('auditor')) score += 3;
    }
    return { item, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const topMatches = scored.filter((entry) => entry.score > 0).slice(0, 3);
  const selected = topMatches.length > 0 ? topMatches.map((e) => e.item) : catalog.slice(0, 3);

  const reply =
    topMatches.length > 0
      ? 'Encontré estos servicios de CNJ - Integridad Contable que se ajustan a lo que necesitas. Puedes agregar cualquiera directamente a tu carrito para iniciar tu contratación.'
      : 'En CNJ - Integridad Contable te ayudamos con tributación SUNAT, contabilidad mensual, planillas, constitución de empresas y auditoría. Aquí tienes nuestros servicios más solicitados para que los agregues a tu carrito:';

  return {
    reply,
    recommendedServiceIds: selected.map((s) => Number(s.id)),
    quickReplies: [
      'Necesito declarar ante SUNAT',
      'Quiero constituir mi empresa',
      'Ver servicios de planillas',
    ],
    source: 'fallback',
  };
}

// Extrae JSON de la respuesta textual de Gemini
function parseModelJson(rawText) {
  if (!rawText) return null;
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch (e) {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch (_) {
        return null;
      }
    }
    return null;
  }
}

// Llama a la API REST de Gemini desde el backend
async function queryGemini(message, history, catalog) {
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY no configurada en el backend');
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    GEMINI_MODEL
  )}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;

  const contents = [];
  const safeHistory = Array.isArray(history) ? history.slice(-6) : [];
  safeHistory.forEach((turn) => {
    if (!turn || !turn.text) return;
    contents.push({
      role: turn.role === 'model' ? 'model' : 'user',
      parts: [{ text: String(turn.text).slice(0, 1000) }],
    });
  });
  contents.push({
    role: 'user',
    parts: [{ text: String(message || '').slice(0, 1000) }],
  });

  const payload = {
    systemInstruction: {
      parts: [{ text: buildSystemPrompt(catalog) }],
    },
    contents,
    generationConfig: {
      temperature: 0.4,
      maxOutputTokens: 512,
      responseMimeType: 'application/json',
    },
  };

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Gemini API HTTP ${response.status}: ${errorBody.slice(0, 300)}`);
  }

  const data = await response.json();
  const rawText =
    data &&
    data.candidates &&
    data.candidates[0] &&
    data.candidates[0].content &&
    data.candidates[0].content.parts
      ? data.candidates[0].content.parts.map((p) => p.text || '').join('')
      : '';

  const parsed = parseModelJson(rawText);
  if (!parsed || typeof parsed.reply !== 'string') {
    throw new Error('La respuesta de Gemini no tuvo el formato JSON esperado');
  }

  const validIds = new Set(catalog.map((c) => Number(c.id)));
  const recommendedServiceIds = Array.isArray(parsed.recommendedServiceIds)
    ? parsed.recommendedServiceIds
        .map((id) => Number(id))
        .filter((id) => validIds.has(id))
        .slice(0, 3)
    : [];

  const quickReplies = Array.isArray(parsed.quickReplies)
    ? parsed.quickReplies.map((q) => String(q).trim()).filter(Boolean).slice(0, 3)
    : ['Ver más servicios', 'Abrir carrito'];

  return {
    reply: parsed.reply.trim(),
    recommendedServiceIds,
    quickReplies,
    source: 'gemini',
    model: GEMINI_MODEL,
  };
}

const MP_ORDERS_API = 'https://api.mercadopago.com/v1/orders';
const MP_TEST_PAYER_EMAIL = 'comprador.cnjcontable@gmail.com';

const MP_REJECTION_MESSAGES = {
  insufficient_amount: 'Fondos insuficientes. Con tarjetas de prueba usa el titular APRO.',
  cc_rejected_insufficient_amount: 'Fondos insuficientes. Con tarjetas de prueba usa el titular APRO.',
  bad_filled_card_data: 'Revisa los datos de la tarjeta.',
  cc_rejected_bad_filled_security_code: 'El código de seguridad es incorrecto.',
  cc_rejected_bad_filled_date: 'La fecha de vencimiento es incorrecta.',
  cc_rejected_bad_filled_other: 'Revisa los datos de la tarjeta.',
  required_call_for_authorize: 'El banco rechazó el pago. Con tarjetas de prueba usa el titular APRO.',
  cc_rejected_call_for_authorize: 'El banco rechazó el pago. Con tarjetas de prueba usa el titular APRO.',
  card_disabled: 'La tarjeta está deshabilitada.',
  cc_rejected_card_disabled: 'La tarjeta está deshabilitada.',
  high_risk: 'Mercado Pago rechazó el pago por seguridad.',
  cc_rejected_high_risk: 'Mercado Pago rechazó el pago por seguridad.',
  rejected_by_issuer: 'El banco rechazó el pago. Con tarjetas de prueba usa el titular APRO.',
  cc_rejected_other_reason: 'El pago fue rechazado. Prueba la tarjeta 5031 7557 3453 0604 con titular APRO.',
  processing_error: 'No se pudo procesar el pago. Inténtalo de nuevo.',
  invalid_installments: 'El número de cuotas no es válido.',
  max_attempts_exceeded: 'Demasiados intentos. Espera un momento e inténtalo de nuevo.',
  cc_rejected_duplicated_payment: 'Pago duplicado. Espera un momento e inténtalo de nuevo.',
  failed:
    'El pago fue rechazado. En prueba el titular debe ser exactamente APRO (tarjeta 5031 7557 3453 0604, vence 11/30, CVV 123, DNI 12345678).',
};

function resolveCardType(paymentTypeId, paymentMethodId) {
  const type = String(paymentTypeId || '').toLowerCase();
  if (type === 'debit_card' || type === 'credit_card') return type;
  const method = String(paymentMethodId || '').toLowerCase();
  if (method.startsWith('deb')) return 'debit_card';
  return 'credit_card';
}

function buildMercadoPagoOrderBody({ amount, description, formData }) {
  const total = (Math.round(Number(amount) * 100) / 100).toFixed(2);
  const method = formData.payment_method_id || 'master';
  const cardType = resolveCardType(formData.payment_type_id, method);
  const payment = {
    amount: total,
    payment_method: {
      id: method,
      type: cardType,
      installments: Number(formData.installments) || 1,
    },
  };
  if (formData.token) payment.payment_method.token = formData.token;

  const payer = {
    email: MP_TEST_PAYER_EMAIL,
  };
  const identification = formData.payer && formData.payer.identification;
  if (identification && identification.type && identification.number) {
    payer.identification = {
      type: String(identification.type),
      number: String(identification.number),
    };
  }

  return {
    type: 'online',
    processing_mode: 'automatic',
    total_amount: total,
    description: String(description || 'Servicios CNJ - Integridad Contable').slice(0, 80),
    external_reference: `cnj-${randomUUID()}`,
    payer,
    transactions: {
      payments: [payment],
    },
  };
}

function getMercadoPagoErrorMessage(status, data, detail) {
  const cause = (data.errors && data.errors[0]) || (data.cause && data.cause[0]) || {};
  const nestedDetail = Array.isArray(cause.details) ? cause.details[0] : null;
  const detailCode =
    detail ||
    (nestedDetail && nestedDetail.code) ||
    (nestedDetail && nestedDetail.message) ||
    cause.code;

  const text = [
    data.message,
    data.error,
    detail,
    cause.message,
    cause.description,
    cause.code,
    nestedDetail && nestedDetail.message,
    nestedDetail && nestedDetail.code,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (text.includes('invalid users involved') || text.includes('cannot operate between these users')) {
    return 'El correo del pagador no puede ser el de tu cuenta de Mercado Pago. Usa otro correo de prueba.';
  }
  if (text.includes('invalid test user email')) {
    return `El correo del pagador no es válido en el entorno de prueba. Usa ${MP_TEST_PAYER_EMAIL}.`;
  }
  if (
    text.includes('unauthorized use of live credentials') ||
    text.includes('una de las partes es de prueba')
  ) {
    return 'Mercado Pago está mezclando prueba y producción. Verifica que MP_PUBLIC_KEY y MP_ACCESS_TOKEN sean ambos de Prueba.';
  }
  if (
    status === 401 &&
    (text.includes('invalid') || text.includes('unauthorized') || text.includes('malformed'))
  ) {
    return 'Las credenciales de Mercado Pago no son válidas. Revisa MP_ACCESS_TOKEN en .env.';
  }

  return (
    MP_REJECTION_MESSAGES[detailCode] ||
    MP_REJECTION_MESSAGES[detail] ||
    MP_REJECTION_MESSAGES[cause.code] ||
    cause.message ||
    cause.description ||
    data.message ||
    detail ||
    'El pago no fue aprobado. En prueba usa titular APRO.'
  );
}

// Cobra en Mercado Pago usando la Orders API (misma lógica que Semana 16)
async function chargeMercadoPagoOrder({ amount, description, formData }) {
  if (!MP_ACCESS_TOKEN) {
    const err = new Error('Falta MP_ACCESS_TOKEN en el archivo .env del backend');
    err.statusCode = 503;
    throw err;
  }

  const orderBody = buildMercadoPagoOrderBody({ amount, description, formData });

  let response;
  try {
    response = await fetch(MP_ORDERS_API, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${MP_ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': randomUUID(),
      },
      body: JSON.stringify(orderBody),
    });
  } catch (_) {
    const err = new Error('No se pudo contactar con Mercado Pago. Inténtalo de nuevo.');
    err.statusCode = 502;
    throw err;
  }

  const raw = await response.json().catch(() => ({}));
  const order = raw.data && (raw.errors || raw.data.transactions) ? raw.data : raw;
  const payment =
    (order.transactions && order.transactions.payments && order.transactions.payments[0]) || {};
  const status = order.status || payment.status;
  const detail =
    payment.status_detail ||
    order.status_detail ||
    (raw.errors && raw.errors[0] && raw.errors[0].details && raw.errors[0].details[0] && raw.errors[0].details[0].message) ||
    (raw.errors && raw.errors[0] && raw.errors[0].details && raw.errors[0].details[0] && raw.errors[0].details[0].code) ||
    (raw.errors && raw.errors[0] && raw.errors[0].code);

  if (status === 'processed' || status === 'accredited') {
    return {
      method: 'mercadopago',
      paymentId: payment.id || order.id,
      paymentMethod: (payment.payment_method && payment.payment_method.id) || formData.payment_method_id,
      email: formData.payer && formData.payer.email ? formData.payer.email : undefined,
      status: 'approved',
    };
  }

  if (!response.ok || status === 'failed' || status === 'rejected') {
    console.error('[CNJ Mercado Pago]', response.status, { status, detail, errors: raw.errors });
  }

  const err = new Error(getMercadoPagoErrorMessage(response.status, raw, detail));
  err.statusCode = 402;
  throw err;
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1024 * 1024) {
        reject(new Error('Payload demasiado grande'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function serveStaticFile(reqPath, res) {
  const cleanPath = decodeURIComponent(reqPath.split('?')[0]);
  const relativePath = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');

  // Bloquea el acceso público a archivos sensibles del servidor
  const baseName = path.basename(relativePath).toLowerCase();
  if (
    baseName.startsWith('.env') ||
    baseName === 'server.js' ||
    baseName === 'package.json' ||
    relativePath.includes('..')
  ) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Acceso denegado');
    return;
  }

  const fullPath = path.join(ROOT_DIR, relativePath);
  if (!fullPath.startsWith(ROOT_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Acceso denegado');
    return;
  }

  fs.stat(fullPath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Archivo no encontrado');
      return;
    }

    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType });
    fs.createReadStream(fullPath).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  const urlPath = (req.url || '/').split('?')[0];

  if (req.method === 'GET' && urlPath === '/api/health') {
    sendJson(res, 200, {
      status: 'ok',
      geminiConfigured: Boolean(GEMINI_API_KEY),
      model: GEMINI_MODEL,
      mercadoPagoConfigured: Boolean(MP_PUBLIC_KEY && MP_ACCESS_TOKEN),
    });
    return;
  }

  if (req.method === 'GET' && urlPath === '/api/payments/config') {
    sendJson(res, 200, {
      configured: Boolean(MP_PUBLIC_KEY && MP_ACCESS_TOKEN),
      publicKey: MP_PUBLIC_KEY,
    });
    return;
  }

  if (req.method === 'POST' && urlPath === '/api/payments/mercadopago/charge') {
    try {
      const rawBody = await readRequestBody(req);
      const body = JSON.parse(rawBody || '{}');
      const amount = Number(body.amount || 0);
      const formData = body.formData || {};

      if (amount <= 0) {
        sendJson(res, 400, { error: 'El monto a cobrar debe ser mayor a cero.' });
        return;
      }
      if (!formData.token && !formData.payment_method_id) {
        sendJson(res, 400, { error: 'Faltan los datos del pago de Mercado Pago.' });
        return;
      }

      const payment = await chargeMercadoPagoOrder({
        amount,
        description: body.description || 'Servicios CNJ - Integridad Contable',
        formData,
      });
      sendJson(res, 200, { ok: true, payment });
    } catch (err) {
      sendJson(res, err.statusCode || 500, {
        error: err.message || 'No se pudo procesar el pago con Mercado Pago.',
      });
    }
    return;
  }

  if (req.method === 'POST' && urlPath === '/api/chat') {
    try {
      const rawBody = await readRequestBody(req);
      const body = JSON.parse(rawBody || '{}');
      const message = String(body.message || '').trim();
      const history = Array.isArray(body.history) ? body.history : [];
      const catalog = Array.isArray(body.catalog) ? body.catalog : [];

      if (!message) {
        sendJson(res, 400, { error: 'El mensaje es obligatorio.' });
        return;
      }

      try {
        const result = await queryGemini(message, history, catalog);
        sendJson(res, 200, result);
      } catch (geminiErr) {
        console.warn('[CNJ Chatbot] Fallback activado:', geminiErr.message);
        const fallback = buildFallbackResponse(message, catalog);
        sendJson(res, 200, fallback);
      }
    } catch (err) {
      sendJson(res, 400, { error: 'Solicitud inválida.' });
    }
    return;
  }

  if (req.method === 'GET') {
    serveStaticFile(req.url || '/', res);
    return;
  }

  res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Método no permitido');
});

server.listen(PORT, () => {
  console.log(`CNJ - Integridad Contable activo en http://localhost:${PORT}`);
  console.log(`Asistente Gemini configurado: ${GEMINI_API_KEY ? 'Sí' : 'No'} (modelo: ${GEMINI_MODEL})`);
  console.log(`Mercado Pago configurado: ${MP_PUBLIC_KEY && MP_ACCESS_TOKEN ? 'Sí' : 'No'}`);
});
