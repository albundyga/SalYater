/**
 * Motor puro de cálculo y validación para documentos comerciales
 * (pedidos y cotizaciones).
 *
 * Responsabilidad: operar únicamente sobre números y arreglos de líneas en
 * divisas (sin DOM, sin red ni formato regional `es-VE`), para que la grilla
 * y la validación previa al RPC sean deterministas.
 */
import { MAX_SMALLINT } from "./limits.js";

/**
 * Convierte entradas de formularios o JSON a número finito.
 * Tolera coma decimal (p. ej. "1,50" -> 1.5) y devuelve `fallback` si es vacío/NaN.
 */
export function toNum(value, fallback = 0) {
  if (value === "" || value === null || value === undefined) return fallback;
  const n =
    typeof value === "number" ? value : Number(String(value).replace(",", "."));
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Normaliza códigos de producto para comparaciones coherentes con la PK
 * compuesta en BD (`idpedido, codigo` / `idcotizacion, codigo`).
 */
export function normCode(value) {
  return String(value ?? "").trim().toUpperCase();
}

/**
 * Calcula subtotal, IVA y total de una línea en divisas.
 * `precioKey` permite reutilizar el mismo motor con `precioventa` (pedidos/cotizaciones)
 * o `preciounidad` (catálogo/borradores).
 */
export function calcularLineaDocumento(item = {}, precioKey = "precioventa") {
  const codigo = normCode(item.codigo);
  const cantidad = Math.max(0, toNum(item.cantidad, 0));
  const rawPrecio =
    item[precioKey] !== undefined
      ? item[precioKey]
      : item.precioventa ?? item.preciounidad;
  const precio = Math.max(0, toNum(rawPrecio, 0));
  const descuento = Math.max(0, toNum(item.descuento, 0));
  const fraccioniva = Math.min(1, Math.max(0, toNum(item.fraccioniva, 0.16)));

  const bruto = cantidad * precio;
  const subtotal = Math.max(0, bruto - descuento);
  const iva = subtotal * fraccioniva;
  const total = subtotal + iva;

  return {
    codigo,
    cantidad,
    precio,
    descuento,
    fraccioniva,
    subtotal,
    iva,
    total,
  };
}

/**
 * Agrega líneas calculadas y devuelve los totales del documento en divisas.
 */
export function calcularTotalesDocumento(items = [], precioKey = "precioventa") {
  const lineas = (Array.isArray(items) ? items : []).map((item) =>
    calcularLineaDocumento(item, precioKey)
  );

  let subtotal = 0;
  let iva = 0;
  let total = 0;

  for (const linea of lineas) {
    subtotal += linea.subtotal;
    iva += linea.iva;
    total += linea.total;
  }

  return {
    lineas,
    subtotal,
    iva,
    total,
  };
}

/**
 * Devuelve el primer código de producto duplicado (normalizado) o `null`.
 */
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
 * Filtra líneas útiles (código y cantidad > 0), comprueba unicidad de PK
 * y valida límites básicos (como `smallint` cuando se indica) antes del RPC.
 */
export function validarLineasDocumento(
  items = [],
  precioKey = "precioventa",
  { maxCantidad = null } = {}
) {
  const validas = (Array.isArray(items) ? items : []).filter(
    (item) => normCode(item?.codigo) && toNum(item?.cantidad, 0) > 0
  );

  if (!validas.length) {
    return {
      ok: false,
      error: "Agrega al menos un producto válido con cantidad mayor a 0.",
      lineas: [],
    };
  }

  const duplicado = validarCodigosUnicos(validas);
  if (duplicado) {
    return {
      ok: false,
      error: `No se puede repetir el producto "${duplicado}" en el mismo documento.`,
      lineas: [],
    };
  }

  if (maxCantidad != null) {
    const excedida = validas.find((item) => toNum(item?.cantidad, 0) > maxCantidad);
    if (excedida) {
      return {
        ok: false,
        error: `La cantidad de "${normCode(excedida.codigo)}" supera el máximo permitido (${maxCantidad}).`,
        lineas: [],
      };
    }
  }

  return {
    ok: true,
    error: null,
    lineas: validas.map((item) => calcularLineaDocumento(item, precioKey)),
  };
}

export { MAX_SMALLINT };