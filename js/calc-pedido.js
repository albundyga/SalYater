/**
 * Motor puro de cálculo y validación para pedidos (calc-pedido.js).
 *
 * Responsabilidad: operar exclusivamente sobre valores numéricos y arreglos
 * de líneas en divisas (sin DOM, sin red y sin formato regional `es-VE`),
 * para que la grilla y la validación previa al RPC sean deterministas.
 */

// Convierte entradas de formularios o JSON a número finito; tolera coma decimal
export function toNum(value, fallback = 0) {
  if (value === "" || value === null || value === undefined) return fallback;
  const n =
    typeof value === "number" ? value : Number(String(value).replace(",", "."));
  return Number.isFinite(n) ? n : fallback;
}

// Normaliza códigos de producto para comparaciones coherentes con la PK (idpedido, codigo)
export function normCode(value) {
  return String(value ?? "").trim().toUpperCase();
}

/**
 * Calcula subtotal, IVA y total de una línea en divisas.
 * Acota descuentos para evitar subtotales negativos y `fraccioniva` al rango [0, 1].
 */
export function calcularLinea(item = {}) {
  const codigo = normCode(item.codigo);
  const cantidad = Math.max(0, toNum(item.cantidad, 0));
  const precioventa = Math.max(0, toNum(item.precioventa, 0));
  const descuento = Math.max(0, toNum(item.descuento, 0));
  const fraccioniva = Math.min(1, Math.max(0, toNum(item.fraccioniva, 0.16)));

  const bruto = cantidad * precioventa;
  const subtotal = Math.max(0, bruto - descuento);
  const iva = subtotal * fraccioniva;
  const total = subtotal + iva;

  return {
    codigo,
    cantidad,
    precioventa,
    descuento,
    fraccioniva,
    subtotal,
    iva,
    total,
  };
}

// Agrega líneas calculadas y acumula totales del pedido
export function calcularTotalesPedido(items = []) {
  const lineas = (Array.isArray(items) ? items : []).map(calcularLinea);

  let subtotal = 0;
  let iva = 0;
  let total = 0;

  for (const l of lineas) {
    subtotal += l.subtotal;
    iva += l.iva;
    total += l.total;
  }

  return {
    lineas,
    subtotal,
    iva,
    total,
  };
}

// Devuelve el primer código repetido (normalizado) o `null` si todos son únicos
export function validarCodigosUnicos(items = []) {
  const vistos = new Set();

  for (const item of Array.isArray(items) ? items : []) {
    const code = normCode(item?.codigo);
    if (!code) continue;
    if (vistos.has(code)) return code;
    vistos.add(code);
  }

  return null;
}

/**
 * Filtra líneas útiles (código y cantidad > 0), verifica unicidad de PK
 * y devuelve `{ ok, error, lineas }` para fallar rápido antes de llamar al RPC.
 */
export function validarLineasPedido(items = []) {
  const validas = (Array.isArray(items) ? items : []).filter(
    (item) => normCode(item?.codigo) && toNum(item?.cantidad, 0) > 0
  );

  if (!validas.length) {
    return {
      ok: false,
      error: "Selecciona o busca al menos un producto válido con cantidad mayor a 0.",
      lineas: [],
    };
  }

  const duplicado = validarCodigosUnicos(validas);
  if (duplicado) {
    return {
      ok: false,
      error: `No se puede repetir el producto "${duplicado}" en el mismo pedido.`,
      lineas: [],
    };
  }

  return {
    ok: true,
    error: null,
    lineas: validas.map(calcularLinea),
  };
}