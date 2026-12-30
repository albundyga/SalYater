import {
  VIEW_NAME,
  CAL_TABLE,
  DB_NAME,
  STORE_NAME
} from "./config.js";
import { sb } from "./sb.js";

let localDb = null;

export function openLocalDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 3);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: ["impresora", "campo"] });
      }
    };
    req.onsuccess = () => {
      localDb = req.result;
      resolve(localDb);
    };
    req.onerror = () => reject(req.error);
  });
}

export function cacheCalibration(rows) {
  if (!localDb) return;
  const tx = localDb.transaction(STORE_NAME, "readwrite");
  const store = tx.objectStore(STORE_NAME);
  rows.forEach((r) => store.put(r));
}

export const fetchPrinters = () => sb(`${CAL_TABLE}?select=impresora`);

export const fetchCalibration = (printer) =>
  sb(
    `${CAL_TABLE}?impresora=eq.${encodeURIComponent(printer)}&order=bloque.asc,campo.asc`
  );

export const patchCalibrationField = (printer, campo, payload) =>
  sb(
    `${CAL_TABLE}?impresora=eq.${encodeURIComponent(printer)}&campo=eq.${encodeURIComponent(campo)}`,
    { method: "PATCH", body: JSON.stringify(payload) }
  );

export const upsertCalibrationRows = (rows) =>
  sb(`${CAL_TABLE}?on_conflict=impresora,campo`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify(rows)
  });

export const fetchPedidoIds = () =>
  sb(`${VIEW_NAME}?select=idpedido&order=idpedido.desc&limit=500`);

export const fetchPedidoRows = (idpedido) =>
  sb(`${VIEW_NAME}?idpedido=eq.${encodeURIComponent(idpedido)}`);