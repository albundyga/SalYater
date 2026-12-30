/**
 * Controlador de interfaz para Gestión de Cotizaciones (cotizaciones.html).
 *
 * Responsabilidad: conectar el DOM con `cotizaciones-service.js` y el motor
 * de cálculo `calc-documento.js`, conservando el estado de pantalla (modo
 * create/edit, catálogos en memoria, navegación histórica, sincronización de
 * catálogo, conversión a pedido y enlace al PDF).
 */
import { esc, toDisplayDate, toIsoDate } from "./format.js";
import { toNum } from "./calc-documento.js";
import { createCotizacionesItemsUI } from "./cotizaciones-items-ui.js";
import {
  loadCotizacionCatalogs,
  loadCotizacionList,
  loadCotizacion,
  saveCotizacion,
  syncProductosBidireccional,
  getDirtyProductMap,
  convertirCotizacionAPedido,
} from "./cotizaciones-service.js";

const $ = (id) => document.getElementById(id);

let clientesMap = new Map();
let productosList = [];
let productosMap = new Map();
let condicionesPago = [];
let tiemposEntrega = [];
let cotRows = [];
let cotIds = [];
const cotCache = new Map();
let mode = "create"; // "create" | "edit"
let itemsUI;

function setStatus(msg, type = "") {
  const el = $("status");
  if (!el) return;
  el.textContent = msg;
  el.className = type ? `status ${type}` : "status";
}

function updateSyncBadge() {
  const badge = $("syncBadge");
  if (!badge) return;
  const pending = Object.keys(getDirtyProductMap()).length;
  badge.textContent = pending
    ? `${pending} cambio(s) pendiente(s)`
    : "Catálogo al día";
}

function getCotSelectEl() {
  return $("cotSelect") || $("selCotizacion");
}

function getItemsBodyEl() {
  return $("itemsBody") || $("tbodyItems");
}

function extractSavedId(result) {
  if (result == null) return null;
  if (typeof result === "object") {
    const raw =
      result.idcotizacion ?? result.id ?? result.data?.idcotizacion ?? null;
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  const num = Number(result);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function setHeaderLock(isEdit) {
  // En edición se bloquea idcliente para mantener coherencia con el historial
  if ($("idcliente")) $("idcliente").disabled = isEdit;
  if ($("idempleado")) $("idempleado").disabled = false;
  if ($("fecha")) $("fecha").readOnly = false;
}

function updateNavButtons() {
  const sel = getCotSelectEl();
  if (!sel) return;
  const idx = cotIds.indexOf(String(sel.value));
  if ($("btnPrev")) $("btnPrev").disabled = cotIds.length === 0 || idx <= 0;
  if ($("btnNext")) {
    $("btnNext").disabled =
      cotIds.length === 0 || idx === -1 || idx >= cotIds.length - 1;
  }
}

function syncClienteInfo() {
  const c = clientesMap.get(String($("idcliente")?.value || ""));
  const setVal = (ids, val) => {
    for (const id of ids) {
      if ($(id)) $(id).value = val;
    }
  };
  setVal(["cliente_rif", "cliRif"], c?.rif || "");
  setVal(["cliente_telefono", "cliTel"], c?.telefono || "");
  setVal(["cliente_direccion", "cliDir"], c?.direccion || "");
  setVal(["cliente_ciudad", "cliCiu"], c?.ciudad || "");
}

function fillSelectOptions(selectId, list, currentValue = "", placeholder = "-- Seleccionar --") {
  const sel = $(selectId);
  if (!sel || sel.tagName !== "SELECT") return;
  const values = (list || []).map((x) => String(x.idkey ?? x));
  const opts = [`<option value="">${esc(placeholder)}</option>`];

  for (const v of values) {
    const isSel = v === String(currentValue) ? "selected" : "";
    opts.push(`<option value="${esc(v)}" ${isSel}>${esc(v)}</option>`);
  }

  if (currentValue && !values.includes(String(currentValue))) {
    opts.push(
      `<option value="${esc(currentValue)}" selected>${esc(currentValue)} (histórico)</option>`
    );
  }

  sel.innerHTML = opts.join("");
}

function buildPdfHref(idcotizacion) {
  const tasa = toNum($("tasacambio")?.value ?? $("tasaPdf")?.value, 1);
  const safeTasa = tasa > 0 ? tasa : 1;
  if (!idcotizacion) return "./cotizacion-pdf.html";
  return `./cotizacion-pdf.html?idcotizacion=${encodeURIComponent(
    idcotizacion
  )}&tasa=${encodeURIComponent(safeTasa)}`;
}

/**
 * Sincroniza el enlace de impresión/PDF (incluido el acceso directo de
 * Cotizacion_1898 si existe en la plantilla) con el idcotizacion activo.
 */
function syncPdfLink(idOverride = null) {
  const id = idOverride ?? $("idcotizacion")?.value;
  const href = buildPdfHref(id);

  const link = $("linkPdf");
  if (link) link.href = href;

  document
    .querySelectorAll('a[href*="cotizacion-pdf.html"], [data-pdf-link]')
    .forEach((el) => {
      el.setAttribute("href", href);
      if (id) {
        el.dataset.idcotizacion = String(id);
        if (/Cotizacion_\d+/i.test(el.textContent || "")) {
          el.textContent = `Cotizacion_${id}`;
        }
      }
    });
}

function syncCotOptionsDatalist() {
  const dl = $("cotOptionsList");
  if (!dl) return;
  dl.innerHTML = cotRows
    .map(
      (r) =>
        `<option value="${esc(r.idcotizacion)}">#${esc(r.idcotizacion)}${
          r.fecha ? ` (${esc(toDisplayDate(r.fecha))})` : ""
        }</option>`
    )
    .join("");
}

async function refreshCotSelect(selectId = null) {
  const { rows, ids } = await loadCotizacionList(300);
  cotRows = rows;
  cotIds = ids;

  const sel = getCotSelectEl();
  if (sel) {
    if (sel.tagName === "SELECT") {
      sel.innerHTML = rows
        .map(
          (r) =>
            `<option value="${esc(r.idcotizacion)}">#${esc(r.idcotizacion)}${
              r.fecha ? ` (${esc(toDisplayDate(r.fecha))})` : ""
            }</option>`
        )
        .join("");
    }
    if (selectId != null) {
      sel.value = String(selectId);
      sel.dataset.selectedId = String(selectId);
    }
  }

  syncCotOptionsDatalist();
  updateNavButtons();
}

function resetToNew() {
  mode = "create";
  setHeaderLock(false);
  if ($("idcotizacion")) $("idcotizacion").value = "";

  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const yyyy = now.getFullYear();
  if ($("fecha")) $("fecha").value = `${dd}/${mm}/${yyyy}`;

  fillSelectOptions(
    "condiciones",
    condicionesPago,
    "Adelantado 100% Orden de Compra",
    "-- Seleccionar --"
  );
  fillSelectOptions(
    "tiempoentrega",
    tiemposEntrega,
    "8 dias",
    "-- Seleccionar --"
  );
  if ($("observaciones")) $("observaciones").value = "";
  if ($("tasacambio")) $("tasacambio").value = "1.0000";
  if ($("tasaPdf")) $("tasaPdf").value = "1.0000";

  const sel = getCotSelectEl();
  if (sel && sel.tagName === "INPUT") sel.value = "";

  const body = getItemsBodyEl();
  if (body) body.innerHTML = "";
  syncClienteInfo();
  syncPdfLink(null);
  itemsUI.addItemRow({});
  updateNavButtons();
  setStatus("Modo: Nueva cotización", "ok");
}

async function openCotizacion(idcotizacion) {
  if (!idcotizacion) return;
  setStatus(`Cargando cotización #${idcotizacion}...`);

  const data = await loadCotizacion(idcotizacion, { cache: cotCache });
  if (!data?.cotizacion) {
    setStatus(`No se encontró la cotización #${idcotizacion}`, "err");
    return;
  }

  const { cotizacion: c, detalles, fallbackNames } = data;

  mode = "edit";
  setHeaderLock(true);
  if ($("idcotizacion")) $("idcotizacion").value = c.idcotizacion;

  const sel = getCotSelectEl();
  if (sel) {
    sel.value = String(c.idcotizacion);
    sel.dataset.selectedId = String(c.idcotizacion);
  }

  if ($("idcliente")) $("idcliente").value = String(c.idcliente ?? "");
  if ($("idempleado")) $("idempleado").value = String(c.idempleado ?? "");
  if ($("fecha")) $("fecha").value = toDisplayDate(c.fecha);
  fillSelectOptions("condiciones", condicionesPago, c.condiciones ?? "", "-- Seleccionar --");
  fillSelectOptions("tiempoentrega", tiemposEntrega, c.tiempoentrega ?? "", "-- Seleccionar --");
  if ($("observaciones")) $("observaciones").value = c.observaciones || "";

  syncClienteInfo();
  syncPdfLink(c.idcotizacion);

  const body = getItemsBodyEl();
  if (body) {
    body.innerHTML = "";
    detalles.forEach((d) => itemsUI.addItemRow(d, fallbackNames));
    if (!detalles.length) itemsUI.addItemRow({});
  }

  updateNavButtons();
  setStatus(`Editando cotización #${c.idcotizacion}`);
}

async function stepCotizacion(delta) {
  if (!cotIds.length) return;
  const sel = getCotSelectEl();
  const current = String(sel?.value ?? $("idcotizacion")?.value ?? "");
  const idx = cotIds.indexOf(current);
  const nextIdx = idx === -1 ? 0 : idx + delta;
  if (nextIdx < 0 || nextIdx >= cotIds.length) return;
  const nextId = cotIds[nextIdx];
  if (sel) sel.value = nextId;
  updateNavButtons();
  await openCotizacion(nextId);
}

async function handleSubmit(e) {
  if (e && typeof e.preventDefault === "function") e.preventDefault();

  const fechaIso = toIsoDate($("fecha")?.value);
  if (!fechaIso) {
    $("fecha")?.focus();
    setStatus("Introduce una fecha válida en formato DD/MM/AAAA.", "err");
    return;
  }

  const items = itemsUI.collectRowItems().filter((r) => r.codigo);
  if (!items.length) {
    setStatus("Selecciona o busca al menos un producto válido.", "err");
    return;
  }

  try {
    setStatus("Guardando...");
    const result = await saveCotizacion({
      mode,
      idcotizacion: $("idcotizacion")?.value,
      cabecera: {
        idcliente: $("idcliente")?.value,
        idempleado: $("idempleado")?.value,
        fecha: fechaIso,
        condiciones: $("condiciones")?.value || "",
        tiempoentrega: $("tiempoentrega")?.value || "",
        observaciones: $("observaciones")?.value || "",
      },
      items,
    });

    const savedId = extractSavedId(result);
    if (!savedId) {
      throw new Error("El servidor no devolvió un idcotizacion válido.");
    }

    cotCache.delete(Number(savedId));
    if ($("idcotizacion")) $("idcotizacion").value = String(savedId);
    syncPdfLink(savedId);
    await refreshCotSelect(savedId);
    await openCotizacion(savedId);

    setStatus(
      `Guardada cotización #${savedId} (${result?.lineas_guardadas ?? items.length} líneas)`,
      "ok"
    );
  } catch (err) {
    console.error(err);
    setStatus(`No se pudo guardar: ${err.message}`, "err");
  }
}

async function handleConvertirPedido() {
  const idcot = Number($("idcotizacion")?.value);
  if (!Number.isFinite(idcot) || idcot <= 0) {
    setStatus("Guarda primero la cotización antes de convertirla en pedido.", "err");
    return;
  }
  if (!confirm(`¿Generar un pedido a partir de la cotización #${idcot}?`)) return;

  try {
    setStatus("Convirtiendo a pedido...");
    const tasaRaw = $("tasacambio")?.value ?? $("tasaPdf")?.value;
    const idPedido = await convertirCotizacionAPedido(idcot, tasaRaw);
    setStatus(
      `Pedido #${idPedido} generado desde la cotización #${idcot}.`,
      "ok"
    );
  } catch (err) {
    console.error(err);
    setStatus(`Error al convertir a pedido: ${err.message}`, "err");
  }
}

export async function initCotizacionesPage() {
  if (typeof window.renderHomeButton === "function") {
    window.renderHomeButton("#homeSlot") ||
      window.renderHomeButton("#barra-acciones-cotizacion");
  }

  const catalogs = await loadCotizacionCatalogs();
  clientesMap = catalogs.clientesMap;
  productosList = catalogs.productosList;
  productosMap = catalogs.productosMap;
  condicionesPago = catalogs.condicionesPago || [];
  tiemposEntrega = catalogs.tiemposEntrega || [];
  itemsUI = createCotizacionesItemsUI({
    getBody: getItemsBodyEl,
    getProductosList: () => productosList,
    setProductosList: (list) => {
      productosList = list;
    },
    getProductosMap: () => productosMap,
    setProductosMap: (map) => {
      productosMap = map;
    },
    setStatus,
    updateSyncBadge,
  });

  if ($("idcliente")) {
    $("idcliente").innerHTML = [
      '<option value="">-- Seleccionar cliente --</option>',
      ...catalogs.clientes.map(
        (c) =>
          `<option value="${esc(c.idcliente)}">${esc(
            c.nombrecompania
          )} (${esc(c.idcliente)})</option>`
      ),
    ].join("");
  }

  if ($("idempleado")) {
    $("idempleado").innerHTML = [
      '<option value="">-- Seleccionar --</option>',
      ...catalogs.empleados.map((emp) => {
        const fullName = [emp.nombre, emp.apellidos].filter(Boolean).join(" ");
        return `<option value="${esc(emp.idempleado)}">${esc(fullName)}</option>`;
      }),
    ].join("");
  }

  fillSelectOptions("condiciones", condicionesPago, "", "-- Seleccionar --");
  fillSelectOptions("tiempoentrega", tiemposEntrega, "", "-- Seleccionar --");

  itemsUI.syncProdDatalist();
  syncClienteInfo();
  updateSyncBadge();

  if ($("cotForm")) $("cotForm").addEventListener("submit", handleSubmit);
  if ($("btnGuardar")) $("btnGuardar").addEventListener("click", handleSubmit);
  if ($("idcliente")) $("idcliente").addEventListener("change", syncClienteInfo);

  const addBtn = $("btnAddItem") || $("btnAddRow");
  if (addBtn) addBtn.addEventListener("click", () => itemsUI.addItemRow({}));

  if ($("btnNuevo")) $("btnNuevo").addEventListener("click", resetToNew);
  if ($("btnNueva")) $("btnNueva").addEventListener("click", resetToNew);

  const sel = getCotSelectEl();
  if (sel) {
    sel.addEventListener("change", (ev) => openCotizacion(ev.target.value));
    if (sel.tagName === "INPUT") {
      sel.addEventListener("keydown", (ev) => {
        if (ev.key !== "Enter") return;
        ev.preventDefault();
        const match = String(ev.target.value || "").match(/\d+/);
        if (match) openCotizacion(match[0]);
      });
    }
  }

  if ($("btnPrev")) $("btnPrev").addEventListener("click", () => stepCotizacion(-1));
  if ($("btnNext")) $("btnNext").addEventListener("click", () => stepCotizacion(1));

  if ($("btnSyncCatalog")) {
    $("btnSyncCatalog").addEventListener("click", async () => {
      try {
        setStatus("Sincronizando catálogo (bidireccional)...", "ok");
        const sync = await syncProductosBidireccional(true);
        productosList = sync.productosList;
        productosMap = sync.productosMap;
        itemsUI.syncProdDatalist();
        updateSyncBadge();
        const currentId = $("idcotizacion")?.value;
        if (currentId) await loadCotizacion(currentId, { cache: cotCache, forceRefresh: true });
        setStatus(`Catálogo sincronizado (${productosList.length} productos).`, "ok");
      } catch (err) {
        setStatus(`Error al sincronizar catálogo: ${err.message}`, "err");
      }
    });
  }

  if ($("btnConvertirPedido")) {
    $("btnConvertirPedido").addEventListener("click", handleConvertirPedido);
  }

  if ($("btnPdf")) {
    $("btnPdf").addEventListener("click", () => {
      const id = $("idcotizacion")?.value;
      if (!id) {
        return setStatus("Guarda la cotización antes de imprimir.", "err");
      }
      window.open(buildPdfHref(id), "_blank");
    });
  }

  if ($("tasacambio")) {
    $("tasacambio").addEventListener("input", () => syncPdfLink());
  }
  if ($("tasaPdf")) {
    $("tasaPdf").addEventListener("input", () => syncPdfLink());
  }

  await refreshCotSelect();

  const qsId = new URLSearchParams(location.search).get("idcotizacion");
  if (qsId) {
    await openCotizacion(qsId);
  } else if (cotIds.length) {
    await openCotizacion(cotIds[0]);
  } else {
    resetToNew();
  }
}