import { DEFAULT_PRINTER } from "./config.js";
import { createCalibrationLoader } from "./calibration-loader.js";
import {
  openLocalDB,
  cacheCalibration,
  fetchPrinters,
  fetchCalibration,
  patchCalibrationField,
  upsertCalibrationRows,
  fetchPedidoIds,
  fetchPedidoRows
} from "./api.js";
import { mapPedidoRows } from "./mapper.js";
import { applyCalibrationToDOM } from "./calibracion.js";
import { renderBloque1, renderBloque2, renderBloque3, renderCalibrationTable } from "./render.js";

let currentPrinter = DEFAULT_PRINTER;
let calibrationRows = [];
let pedidoIds = [];
let currentPedidoId = null;
const loadCalibrationRows = createCalibrationLoader(fetchCalibration);

const el = (id) => document.getElementById(id);

function syncFieldInputs() {
  const row = calibrationRows.find((r) => r.campo === el("fieldSelect").value);
  el("fieldDx").value = row?.dx_mm ?? 0;
  el("fieldDy").value = row?.dy_mm ?? 0;
  el("fieldW").value = row?.ancho_mm ?? 0;
  el("fieldPt").value = row?.font_size_pt ?? 0;
}

async function loadPrinterList() {
  const select = el("printerSelect");
  try {
    const rows = await fetchPrinters();
    const set = new Set([DEFAULT_PRINTER, currentPrinter]);
    (rows || []).forEach((r) => r.impresora && set.add(r.impresora));
    select.innerHTML = [...set].sort().map((p) =>
      `<option value="${p}" ${p === currentPrinter ? "selected" : ""}>${p}</option>`
    ).join("");
  } catch (err) {
    console.warn("Error cargando impresoras:", err);
    select.innerHTML = `<option value="${DEFAULT_PRINTER}">${DEFAULT_PRINTER}</option>`;
  }
}

async function loadCalibration(printer) {
  calibrationRows = [];
  applyCalibrationToDOM(calibrationRows);
  renderCalibrationTable(calibrationRows);
  syncFieldInputs();
  el("dbStatus").textContent = `Cargando calibración (${printer})...`;

  const result = await loadCalibrationRows(printer);
  if (result.stale) return;
  calibrationRows = result.rows;

  if (result.error) {
    const err = result.error;
    console.warn("Error cargando calibración:", err);
    el("dbStatus").textContent = `Offline (${printer})`;
  } else {
    try {
      cacheCalibration(calibrationRows);
    } catch (err) {
      console.warn("Error guardando caché de calibración:", err);
    }
    el("dbStatus").textContent = `Supabase: ${calibrationRows.length} campos (${printer})`;
  }
  applyCalibrationToDOM(calibrationRows);
  renderCalibrationTable(calibrationRows);
  syncFieldInputs();
}

async function loadPedidoList() {
  const rows = await fetchPedidoIds();
  pedidoIds = [...new Set((rows || []).map((r) => r.idpedido).filter((v) => v != null))];
  el("pedidoSelect").innerHTML = pedidoIds.map((id) => `<option value="${id}">#${id}</option>`).join("");
  if (pedidoIds.length && currentPedidoId == null) currentPedidoId = pedidoIds[0];
}

async function loadPedido(idpedido) {
  if (!idpedido) return;
  let rows;
  try {
    rows = await fetchPedidoRows(idpedido);
  } catch (err) {
    console.error("Error cargando pedido:", err);
    el("dbStatus").textContent = `Error cargando pedido #${idpedido}: ${err.message}`;
    return;
  }
  const model = mapPedidoRows(rows);
  if (!model) {
    el("dbStatus").textContent = `Pedido #${idpedido} sin filas`;
    return;
  }

  currentPedidoId = model.idpedido;
  el("pedidoSelect").value = String(currentPedidoId);
  el("pedidoInput").value = String(currentPedidoId);

  renderBloque1(model.header);
  renderBloque2(model.items);
  renderBloque3(model.footer);
  applyCalibrationToDOM(calibrationRows);

  const extra = model.overflowCount > 0 ? ` — ¡+${model.overflowCount} ítems fuera de límite!` : "";
  el("dbStatus").textContent = `Pedido #${currentPedidoId} (${model.items.length} ítems)${extra}`;
}

async function saveActiveField() {
  const campo = el("fieldSelect").value;
  const existing = calibrationRows.find((r) => r.campo === campo);
  if (!existing) return;

  const payload = {
    dx_mm: parseFloat(el("fieldDx").value) || 0,
    dy_mm: parseFloat(el("fieldDy").value) || 0,
    ancho_mm: (parseFloat(el("fieldW").value) || 0) > 0 ? parseFloat(el("fieldW").value) : existing.ancho_mm,
    font_size_pt: (parseFloat(el("fieldPt").value) || 0) > 0 ? parseFloat(el("fieldPt").value) : existing.font_size_pt,
    actualizado_en: new Date().toISOString()
  };

  await patchCalibrationField(currentPrinter, campo, payload);
  await loadCalibration(currentPrinter);
}

function stepPedido(delta) {
  if (!pedidoIds.length) return;
  const idx = pedidoIds.indexOf(currentPedidoId);
  const next = idx === -1 ? 0 : Math.min(pedidoIds.length - 1, Math.max(0, idx + delta));
  loadPedido(pedidoIds[next]);
}

(async () => {
  try {
    await openLocalDB();
  } catch (err) {
    console.warn("Caché local de calibración no disponible:", err);
  }
  await loadPrinterList();
  await loadCalibration(currentPrinter);
  try {
    await loadPedidoList();
    if (currentPedidoId != null) await loadPedido(currentPedidoId);
  } catch (err) {
    console.error("Error cargando pedidos:", err);
    el("dbStatus").textContent = `Error cargando pedidos: ${err.message}`;
  }

  el("pedidoSelect").addEventListener("change", (e) => loadPedido(Number(e.target.value)));
  el("pedidoInput").addEventListener("change", (e) => loadPedido(Number(e.target.value)));
  el("reloadPedidoBtn").addEventListener("click", () => loadPedido(Number(el("pedidoInput").value || el("pedidoSelect").value)));
  el("prevPedidoBtn").addEventListener("click", () => stepPedido(1));
  el("nextPedidoBtn").addEventListener("click", () => stepPedido(-1));

  el("printerSelect").addEventListener("change", async (e) => {
    currentPrinter = e.target.value;
    await loadCalibration(currentPrinter);
  });

  el("addPrinterBtn").addEventListener("click", async () => {
    const name = el("newPrinterName").value.trim();
    if (!name || !calibrationRows.length) return;
    try {
      const clones = calibrationRows.map(({ actualizado_en, ...rest }) => ({
        ...rest,
        impresora: name,
        actualizado_en: new Date().toISOString()
      }));
      await upsertCalibrationRows(clones);
      el("newPrinterName").value = "";
      currentPrinter = name;
      await loadPrinterList();
      await loadCalibration(currentPrinter);
    } catch (err) {
      console.error("Error creando perfil de impresora:", err);
      el("dbStatus").textContent = `Error creando perfil: ${err.message}`;
    }
  });

  el("fieldSelect").addEventListener("change", syncFieldInputs);
  ["fieldDx", "fieldDy", "fieldW", "fieldPt"].forEach((id) => {
    el(id).addEventListener("input", () => {
      const row = calibrationRows.find((r) => r.campo === el("fieldSelect").value);
      if (!row) return;
      row.dx_mm = parseFloat(el("fieldDx").value) || 0;
      row.dy_mm = parseFloat(el("fieldDy").value) || 0;
      if ((parseFloat(el("fieldW").value) || 0) > 0) row.ancho_mm = parseFloat(el("fieldW").value);
      if ((parseFloat(el("fieldPt").value) || 0) > 0) row.font_size_pt = parseFloat(el("fieldPt").value);
      applyCalibrationToDOM(calibrationRows);
    });
  });

  el("saveSupabaseBtn").addEventListener("click", async () => {
    try {
      await saveActiveField();
    } catch (err) {
      console.error("Error guardando calibración:", err);
      el("dbStatus").textContent = `Error guardando calibración: ${err.message}`;
    }
  });
  el("resetFieldBtn").addEventListener("click", async () => {
    el("fieldDx").value = 0;
    el("fieldDy").value = 0;
    try {
      await saveActiveField();
    } catch (err) {
      console.error("Error restableciendo calibración:", err);
      el("dbStatus").textContent = `Error restableciendo calibración: ${err.message}`;
    }
  });

  const sheet = el("sheet");
  el("toggleCalco").addEventListener("change", (e) => sheet.classList.toggle("show-calco", e.target.checked));
  el("calcoFile").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    el("calcoImg").src = URL.createObjectURL(file);
    sheet.classList.add("show-calco");
    el("toggleCalco").checked = true;
  });

  const syncCalco = () => {
    sheet.style.setProperty("--calco-scale", String((parseFloat(el("calcoScale").value) || 100) / 100));
    sheet.style.setProperty("--calco-x", `${parseFloat(el("calcoX").value) || 0}mm`);
    sheet.style.setProperty("--calco-y", `${parseFloat(el("calcoY").value) || 0}mm`);
  };
  ["calcoScale", "calcoX", "calcoY"].forEach((id) => el(id).addEventListener("input", syncCalco));

  
})();

/**
 * Renderiza el botón HOME hacia index.html.
 * Si se pasa un elemento/selector en `contenedor`, lo inserta ahí.
 * Si no se pasa nada, lo muestra flotante en la esquina inferior izquierda.
 */
function renderHomeButton(contenedor = null) {
  const link = document.createElement('a');
  link.href = 'index.html';
  link.textContent = 'HOME';
  link.setAttribute('aria-label', 'Ir al inicio');

  Object.assign(link.style, {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '10px 16px',
    backgroundColor: '#1e293b',
    color: '#f8fafc',
    border: '1px solid #475569',
    borderRadius: '8px',
    textDecoration: 'none',
    fontWeight: '600',
    fontSize: '14px',
    cursor: 'pointer'
  });

  if (contenedor) {
    const target = typeof contenedor === 'string'
      ? document.querySelector(contenedor)
      : contenedor;
    if (target) {
      target.prepend(link);
      return;
    }
  }

  // Modo flotante (para páginas que no tienen barra inferior propia)
  Object.assign(link.style, {
    position: 'fixed',
    left: '12px',
    bottom: '12px',
    zIndex: '9999',
    boxShadow: '0 4px 12px rgba(0,0,0,0.35)'
  });
  document.body.appendChild(link);

}
  window.renderHomeButton = renderHomeButton;