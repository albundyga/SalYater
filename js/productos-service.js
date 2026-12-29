/**
 * Capa de acceso a datos y validación para Productos (productos-service.js).
 */
import { sb } from "./sb.js";

export const PRODUCTO_COLS = [
  "codigo",
  "categoria",
  "nombreproducto",
  "marca",
  "nombrecompania",
  "costo",
  "preciounidad",
  "cantidadporunidad",
  "unidadesenexistencia",
  "unidadesenpedido",
  "suspendido",
  "adicional",
];

function parseOptionalNum(raw, fieldLabel, isInt = false) {
  const s = String(raw ?? "").trim();
  if (s === "") return null;
  const n = Number(s);
  if (!Number.isFinite(n)) {
    throw new Error(`Valor numérico inválido en ${fieldLabel}.`);
  }
  if (isInt && !Number.isInteger(n)) {
    throw new Error(`Debe ser un número entero en ${fieldLabel}.`);
  }
  return n;
}

export function buildProductoPayload(form) {
  const codigo = String(form?.codigo ?? "").trim();
  if (!codigo) {
    throw new Error("El campo Código es obligatorio.");
  }

  return {
    codigo,
    categoria: String(form?.categoria ?? "").trim() || null,
    nombreproducto: String(form?.nombreproducto ?? "").trim() || null,
    marca: String(form?.marca ?? "").trim() || null,
    nombrecompania: String(form?.nombrecompania ?? "").trim() || null,
    costo: parseOptionalNum(form?.costo, "Costo", false),
    preciounidad: parseOptionalNum(form?.preciounidad, "Precio unidad", false),
    cantidadporunidad: String(form?.cantidadporunidad ?? "").trim() || null,
    unidadesenexistencia: parseOptionalNum(
      form?.unidadesenexistencia,
      "Unidades en existencia",
      true
    ),
    unidadesenpedido: parseOptionalNum(
      form?.unidadesenpedido,
      "Unidades en pedido",
      true
    ),
    suspendido: Boolean(form?.suspendido),
    adicional: String(form?.adicional ?? "").trim() || null,
  };
}

export async function fetchAllProductos(onProgress = null) {
  const all = [];
  const pageSize = 1000;
  let offset = 0;
  const cols = PRODUCTO_COLS.join(",");

  while (true) {
    const batch = await sb(
      `productos?select=${cols}&order=nombreproducto.asc&limit=${pageSize}&offset=${offset}`
    );
    if (!Array.isArray(batch) || !batch.length) break;
    all.push(...batch);
    if (typeof onProgress === "function") onProgress(all.length);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }
  return all;
}

export async function loadProductosCatalog(onProgress = null) {
  const [proveedores, productos] = await Promise.all([
    sb("proveedores?select=nombrecompania&order=nombrecompania.asc"),
    fetchAllProductos(onProgress),
  ]);

  return {
    proveedores: Array.isArray(proveedores) ? proveedores : [],
    productos: Array.isArray(productos) ? productos : [],
  };
}

export async function saveProducto({ isNew, currentId, payload }) {
  if (isNew) {
    await sb("productos", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(payload),
    });
    return payload.codigo;
  }

  const { codigo, ...changes } = payload;
  await sb(`productos?codigo=eq.${encodeURIComponent(currentId)}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify(changes),
  });
  return currentId;
}