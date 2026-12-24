import {
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  VIEW_NAME,
  CAL_TABLE,
  DB_NAME,
  STORE_NAME
} from "./config.js";

const headers = {
  apikey: SUPABASE_ANON_KEY,
  Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
  "Content-Type": "application/json"
};

let localDb = null;

async function sbFetch(path, options = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: { ...headers, ...(options.headers || {}) }
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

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

export const fetchPrinters = () => sbFetch(`${CAL_TABLE}?select=impresora`);

export const fetchCalibration = (printer) =>
  sbFetch(`${CAL_TABLE}?impresora=eq.${encodeURIComponent(printer)}&order=bloque.asc,campo.asc`);

export const patchCalibrationField = (printer, campo, payload) =>
  sbFetch(
    `${CAL_TABLE}?impresora=eq.${encodeURIComponent(printer)}&campo=eq.${encodeURIComponent(campo)}`,
    { method: "PATCH", body: JSON.stringify(payload) }
  );

export const upsertCalibrationRows = (rows) =>
  sbFetch(`${CAL_TABLE}?on_conflict=impresora,campo`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify(rows)
  });

export const fetchPedidoIds = () =>
  sbFetch(`${VIEW_NAME}?select=idpedido&order=idpedido.desc&limit=500`);

export const fetchPedidoRows = (idpedido) =>
  sbFetch(`${VIEW_NAME}?idpedido=eq.${encodeURIComponent(idpedido)}`);