/**
 * Capa de acceso a datos y orquestación para Cotizaciones (cotizaciones-service.js).
 *
 * Responsabilidad: aislar las consultas REST de PostgREST, la caché local del
 * catálogo de productos y las RPC (`guardar_cotizacion_con_detalles` y
 * `crear_pedido_desde_cotizacion`) frente a `cotizaciones-ui.js`.
 */
import { sb, sbRpc } from "./sb.js";
import {
  normCode,
  validarLineasDocumento,
  MAX_SMALLINT,
} from "./calc-documento.js";

const CACHE_KEY = "salyater_productos_cache_v1";
const DIRTY_KEY = "salyater_productos_dirty_v1";
const CACHE_TTL_MS = 1000 * 60 * 60 * 12;

function sortProductosByNombre(list) {
  return [...(list || [])].sort((a, b) =>
    String(a?.nombreproducto || a?.codigo || "").localeCompare(
      String(b?.nombreproducto || b?.codigo || ""),
      "es",
      { sensitivity: "base" }
    )
  );
}

function loadProductosCache() {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
    if (!raw || !Array.isArray(raw.data)) return null;
    return raw;
  } catch {
    return null;
  }
}

function saveProductosCache(data) {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ ts: Date.now(), data: sortProductosByNombre(data) })
    );
  } catch {}
}

export function getDirtyProductMap() {
  try {
    return JSON.parse(localStorage.getItem(DIRTY_KEY) || "{}");
  } catch {
    return {};
  }
}

function setDirtyProductMap(map) {
  try {
    localStorage.setItem(DIRTY_KEY, JSON.stringify(map));
  } catch {}
}

/**
 * Registra un cambio local de producto en `localStorage` y actualiza la caché
 * ordenada para que se refleje de inmediato en la grilla y el `datalist`.
 */
export function markProductoDirty(prod, currentProductos = []) {
  const codigo = normCode(prod?.codigo);
  if (!codigo) return sortProductosByNombre(currentProductos);

  const map = getDirtyProductMap();
  map[codigo] = {
    codigo,
    nombreproducto: prod.nombreproducto ?? null,
    marca: prod.marca ?? null,
    preciounidad: prod.preciounidad ?? null,
  };
  setDirtyProductMap(map);

  const next = [...(currentProductos || [])];
  const idx = next.findIndex((p) => normCode(p.codigo) === codigo);
  if (idx >= 0) next[idx] = { ...next[idx], ...map[codigo] };
  else next.push(map[codigo]);

  const sorted = sortProductosByNombre(next);
  saveProductosCache(sorted);
  return sorted;
}

async function fetchAllProductos() {
  const all = [];
  const pageSize = 1000;
  let offset = 0;

  while (true) {
    const batch = await sb(
      `productos?select=codigo,nombreproducto,marca,preciounidad&order=nombreproducto.asc&limit=${pageSize}&offset=${offset}`
    );
    if (!Array.isArray(batch) || !batch.length) break;
    all.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }

  return sortProductosByNombre(all);
}

/**
 * Sincronización bidireccional del catálogo:
 * 1) Sube cambios pendientes (`DIRTY_KEY`) con upsert en `productos`.
 * 2) Descarga el catálogo completo si se fuerza (`forcePull`), había sucios,
 *    expiró el TTL o no existe caché válida.
 */
export async function syncProductosBidireccional(forcePull = false) {
  const dirtyMap = getDirtyProductMap();
  const dirtyList = Object.values(dirtyMap);
  let pushedCount = 0;

  if (dirtyList.length) {
    await sb("productos?on_conflict=codigo", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(dirtyList),
    });
    pushedCount = dirtyList.length;
    setDirtyProductMap({});
  }

  const cached = loadProductosCache();
  const expired = !cached || Date.now() - (cached.ts || 0) > CACHE_TTL_MS;

  let productosList;
  if (forcePull || dirtyList.length || expired || !cached?.data?.length) {
    productosList = await fetchAllProductos();
    saveProductosCache(productosList);
  } else {
    productosList = sortProductosByNombre(cached.data);
  }

  return {
    productosList,
    productosMap: new Map(productosList.map((p) => [normCode(p.codigo), p])),
    pendingCount: Object.keys(getDirtyProductMap()).length,
    pushedCount,
  };
}

/**
 * Carga catálogos auxiliares de cabecera (`condiciones_pago` y `tiempos_entrega`).
 */
export async function loadCotizacionExtras() {
  const [condicionesPago, tiemposEntrega] = await Promise.all([
    sb("condiciones_pago?select=idkey&order=idkey.asc").catch(() => []),
    sb("tiempos_entrega?select=idkey&order=idkey.asc").catch(() => []),
  ]);

  return {
    condicionesPago: Array.isArray(condicionesPago) ? condicionesPago : [],
    tiemposEntrega: Array.isArray(tiemposEntrega) ? tiemposEntrega : [],
  };
}

/**
 * Carga en paralelo clientes, empleados, catálogo sincronizado de productos y
 * catálogos comerciales de cotizaciones.
 */
export async function loadCotizacionCatalogs() {
  const [clientes, empleados, prodSync, extras] = await Promise.all([
    sb("clientes?select=idcliente,nombrecompania,direccion,ciudad,telefono,rif&order=nombrecompania.asc"),
    sb("empleados?select=idempleado,nombre,apellidos&order=nombre.asc"),
    syncProductosBidireccional(false),
    loadCotizacionExtras(),
  ]);

  const clientesRows = Array.isArray(clientes) ? clientes : [];
  const empleadosRows = Array.isArray(empleados) ? empleados : [];

  return {
    clientes: clientesRows,
    empleados: empleadosRows,
    productosList: prodSync.productosList,
    productosMap: prodSync.productosMap,
    pendingProductChanges: prodSync.pendingCount,
    clientesMap: new Map(clientesRows.map((c) => [String(c.idcliente), c])),
    condicionesPago: extras.condicionesPago,
    tiemposEntrega: extras.tiemposEntrega,
  };
}

/**
 * Obtiene el índice reciente de cotizaciones para el selector, la navegación
 * `◀ / ▶` y el cálculo del siguiente correlativo en modo nueva.
 */
export async function loadCotizacionList(limit = 100) {
  const rows = await sb(
    `cotizaciones?select=idcotizacion,idcliente,fecha&order=idcotizacion.desc&limit=${encodeURIComponent(limit)}`
  );
  const list = Array.isArray(rows) ? rows : [];
  return {
    rows: list,
    ids: list.map((r) => String(r.idcotizacion)),
  };
}

/**
 * Carga cabecera, líneas y nombres de respaldo de una cotización en paralelo.
 * Acepta un `Map` opcional de caché de cabeceras para evitar re-consultar.
 */
export async function loadCotizacion(idcotizacion, { cache = null, forceRefresh = false } = {}) {
  if (!idcotizacion) return null;
  const numId = Number(idcotizacion);
  const encId = encodeURIComponent(numId);

  const cachedHeader =
    !forceRefresh && cache instanceof Map ? cache.get(numId) : null;
  const hasFullHeader = cachedHeader && "condiciones" in cachedHeader;

  const [cots, detalles, vistaRows] = await Promise.all([
    hasFullHeader
      ? Promise.resolve([cachedHeader])
      : sb(`cotizaciones?idcotizacion=eq.${encId}&select=*`),
    sb(`detalles_cotizaciones?idcotizacion=eq.${encId}&select=*&order=codigo.asc`),
    sb(
      `vista_cotizacion_impresion?idcotizacion=eq.${encId}&select=codigo,nombreproducto,marca`
    ).catch(() => []),
  ]);

  const cotizacion = Array.isArray(cots) ? cots[0] || null : null;
  if (!cotizacion) return null;

  if (cache instanceof Map) cache.set(numId, cotizacion);

  const fallbackNames = new Map(
    (Array.isArray(vistaRows) ? vistaRows : []).map((v) => [
      normCode(v.codigo),
      v.nombreproducto,
    ])
  );

  return {
    cotizacion,
    detalles: Array.isArray(detalles) ? detalles : [],
    fallbackNames,
  };
}

/**
 * Valida y normaliza cabecera y líneas antes del guardado atómico vía RPC
 * (`public.guardar_cotizacion_con_detalles`).
 */
export async function saveCotizacion({ mode, idcotizacion, cabecera, items }) {
  const validacion = validarLineasDocumento(items, "precioventa", {
    maxCantidad: MAX_SMALLINT,
  });
  if (!validacion.ok) throw new Error(validacion.error);

  const isEdit = mode === "edit";
  const pIdCotizacion = isEdit ? Number(idcotizacion) : null;
  if (isEdit && (!Number.isFinite(pIdCotizacion) || pIdCotizacion <= 0)) {
    throw new Error("ID de cotización inválido para edición.");
  }

  const rawEmp = cabecera?.idempleado;
  const idempleado =
    rawEmp === "" || rawEmp == null ? null : Number(rawEmp);
  if (idempleado !== null && (!Number.isFinite(idempleado) || idempleado <= 0)) {
    throw new Error("Empleado inválido.");
  }

  const pCabecera = {
    ...(isEdit ? {} : { idcliente: String(cabecera?.idcliente ?? "").trim() }),
    idempleado,
    fecha: cabecera?.fecha,
    condiciones: cabecera?.condiciones?.trim() || null,
    tiempoentrega: cabecera?.tiempoentrega?.trim() || null,
    observaciones: cabecera?.observaciones?.trim() || null,
  };

  const pDetalles = validacion.lineas.map((l) => ({
    codigo: l.codigo,
    cantidad: l.cantidad,
    precioventa: l.precio,
    descuento: l.descuento,
    fraccioniva: l.fraccioniva,
  }));

  return sbRpc("guardar_cotizacion_con_detalles", {
    p_idcotizacion: pIdCotizacion,
    p_cabecera: pCabecera,
    p_detalles: pDetalles,
  });
}

/**
 * Convierte una cotización guardada en un pedido mediante la RPC
 * `public.crear_pedido_desde_cotizacion`.
 */
export async function convertirCotizacionAPedido(idcotizacion, tasaCambio = null) {
  const numId = Number(idcotizacion);
  if (!Number.isFinite(numId) || numId <= 0) {
    throw new Error("Guarda primero la cotización antes de convertirla en pedido.");
  }

  const tasaNum = Number(tasaCambio);
  const p_tasacambio =
    Number.isFinite(tasaNum) && tasaNum > 0 ? tasaNum : null;

  const data = await sbRpc("crear_pedido_desde_cotizacion", {
    p_idcotizacion: numId,
    p_tasacambio,
  });

  if (Array.isArray(data)) return data[0]?.idpedido ?? data[0] ?? data;
  return data?.idpedido ?? data;
}