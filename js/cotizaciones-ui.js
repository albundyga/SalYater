/**
 * Controlador de interfaz para Gestión de Cotizaciones (cotizaciones.html).
 *
 * Responsabilidad: conectar el DOM con `cotizaciones-service.js` y el motor
 * de cálculo `calc-documento.js`, conservando el estado de pantalla (modo
 * create/edit, catálogos en memoria, navegación histórica, sincronización de
 * catálogo, conversión a pedido y enlace al PDF).
 */
import { esc } from "./format.js";
import { normCode, calcularTotalesDocumento, toNum } from "./calc-documento.js";
import {
  loadCotizacionCatalogs,
  loadCotizacionList,
  loadCotizacion,
  saveCotizacion,
  syncProductosBidireccional,
  markProductoDirty,
  getDirtyProductMap,
  convertirCotizacionAPedido,
} from "./cotizaciones-service.js";

const $ = (id) => document.getElementById(id);

const fmt = (n) =>
  Number(n || 0).toLocaleString("es-VE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

let clientesMap = new Map();
let productosList = [];
let productosMap = new Map();
let condicionesPago = [];
let tiemposEntrega = [];
let cotRows = [];
let cotIds = [];
const cotCache = new Map();
let mode = "create"; // "create" | "edit"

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

function syncProdDatalist() {
  const dl = $("prodOptionsList");
  if (!dl) return;
  dl.innerHTML = productosList
    .map((p) => `<option value="${esc(p.nombreproducto || p.codigo)}"></option>`)
    .join("");
}

function findProductoByQuery(q) {
  const s = String(q || "").trim().toLowerCase();
  if (!s) return null;

  const exact = productosList.find(
    (p) =>
      String(p.nombreproducto || "").toLowerCase() === s ||
      String(p.codigo || "").toLowerCase() === s
  );
  if (exact) return exact;

  const prefix = productosList.find(
    (p) =>
      String(p.nombreproducto || "").toLowerCase().startsWith(s) ||
      String(p.codigo || "").toLowerCase().startsWith(s)
  );
  if (prefix) return prefix;

  return (
    productosList.find(
      (p) =>
        String(p.nombreproducto || "").toLowerCase().includes(s) ||
        String(p.codigo || "").toLowerCase().includes(s)
    ) || null
  );
}

// Conversión entre formato visible (DD/MM/AAAA) e ISO (YYYY-MM-DD) para PostgreSQL
function toDisplayDate(val) {
  if (!val) return "";
  const s = String(val).slice(0, 10);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
}

function toIsoDate(val) {
  const s = String(val ?? "").trim();
  const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const y = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== mo - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function collectRowItems() {
  const body = getItemsBodyEl();
  if (!body) return [];

  return [...body.querySelectorAll("tr")].map((tr) => {
    const codigo = (tr.querySelector(".it-codigo")?.value || "").trim();
    const cantidad = toNum(
      tr.querySelector(".inp-cant, .it-cant")?.value,
      0
    );
    const precio = toNum(
      tr.querySelector(".inp-precio, .it-precio")?.value,
      0
    );
    const dctoEl = tr.querySelector(".it-dcto");
    const descEl = tr.querySelector(".inp-desc");
    const descuento = dctoEl
      ? cantidad * precio * (Math.max(0, toNum(dctoEl.value, 0)) / 100)
      : toNum(descEl?.value, 0);
    const fraccioniva = toNum(
      tr.querySelector(".inp-iva, .it-iva")?.value,
      0.16
    );

    return {
      tr,
      codigo,
      cantidad,
      precioventa: precio,
      descuento,
      fraccioniva,
    };
  });
}

function recalc() {
  const rows = collectRowItems();
  const calc = calcularTotalesDocumento(rows, "precioventa");

  rows.forEach((row, idx) => {
    const line = calc.lineas[idx];
    const cell = row.tr.querySelector(".line-sub, .it-monto");
    if (cell && line) cell.textContent = fmt(line.subtotal);
  });

  const setText = (ids, val) => {
    for (const id of ids) {
      if ($(id)) $(id).textContent = fmt(val);
    }
  };
  setText(["sumSub", "tSubtotal"], calc.subtotal);
  setText(["sumIva", "tIva"], calc.iva);
  setText(["sumTotal", "tTotal"], calc.total);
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

function addItemRow(item = {}, fallbackNames = new Map()) {
  const body = getItemsBodyEl();
  if (!body) return;

  const tr = document.createElement("tr");
  const targetCode = normCode(item.codigo);
  const prod = targetCode ? productosMap.get(targetCode) : null;
  const fallbackLabel =
    fallbackNames.get(targetCode) || item.nombreproducto || targetCode;
  const initialLabel = prod
    ? prod.nombreproducto || prod.codigo
    : targetCode
      ? fallbackLabel
      : "";

  const snapshotPrice =
    item.precioventa != null
      ? Number(item.precioventa)
      : Number(prod?.preciounidad || 0);

  const hasDctoCol = Boolean(body.closest("table")?.querySelector(".it-dcto") || $("tbodyItems"));

  tr.innerHTML = hasDctoCol
    ? `
      <td class="cell-producto" data-label="Producto (código)">
        <input
          type="text"
          class="it-prod"
          list="prodOptionsList"
          placeholder="Escribe y pulsa Enter..."
          autocomplete="off"
          value="${esc(initialLabel)}"
          data-selected-label="${esc(initialLabel)}"
          data-typing="0"
          required
        />
        <input type="hidden" class="it-codigo" value="${esc(item.codigo || "")}" />
      </td>
      <td class="it-marca" data-label="Marca">${esc(prod?.marca ?? "")}</td>
      <td data-label="Cant."><input type="number" class="it-cant inp-cant num" step="1" min="1" max="32767" value="${item.cantidad ?? 1}" required /></td>
      <td data-label="Dcto %"><input type="number" class="it-dcto num" step="0.01" min="0" max="100" value="${item.descuento_pct ?? 0}" /></td>
      <td data-label="Precio U."><input type="number" class="it-precio inp-precio num" step="0.01" min="0" value="${snapshotPrice.toFixed(2)}" required /></td>
      <td data-label="IVA"><input type="number" class="it-iva inp-iva num" step="0.01" min="0" max="1" value="${item.fraccioniva ?? 0.16}" /></td>
      <td class="num it-monto line-sub" data-label="Monto">0,00</td>
      <td class="cell-actions">
        <div class="row-actions">
          <button type="button" class="btn-sm it-edit-cache" title="Actualizar producto en caché (pendiente de sync)">✎</button>
          <button type="button" class="btn-sm btn-danger btn-del" title="Quitar">✕</button>
        </div>
      </td>
    `
    : `
      <td>
        <input
          type="text"
          class="it-prod"
          list="prodOptionsList"
          placeholder="Escribe y pulsa Enter..."
          autocomplete="off"
          value="${esc(initialLabel)}"
          data-selected-label="${esc(initialLabel)}"
          data-typing="0"
          required
        />
        <input type="hidden" class="it-codigo" value="${esc(item.codigo || "")}" />
      </td>
      <td><input type="number" class="inp-cant" step="1" min="1" max="32767" value="${item.cantidad ?? 1}" required /></td>
      <td><input type="number" class="inp-precio" step="0.01" min="0" value="${snapshotPrice.toFixed(2)}" required /></td>
      <td><input type="number" class="inp-desc" step="0.01" min="0" value="${item.descuento ?? 0}" /></td>
      <td><input type="number" class="inp-iva" step="0.01" min="0" max="1" value="${item.fraccioniva ?? 0.16}" /></td>
      <td class="num line-sub">0,00</td>
      <td><button type="button" class="ghost btn-del">✕</button></td>
    `;

  const prodInput = tr.querySelector(".it-prod");
  const codeInput = tr.querySelector(".it-codigo");
  const inpPrecio = tr.querySelector(".inp-precio, .it-precio");

  function applyProductoMatch(p) {
    if (!p) return false;
    const label = p.nombreproducto || p.codigo;
    codeInput.value = p.codigo;
    prodInput.value = label;
    prodInput.dataset.selectedLabel = label;
    prodInput.dataset.typing = "0";
    const marcaCell = tr.querySelector(".it-marca");
    if (marcaCell) marcaCell.textContent = p.marca ?? "";
    if (p.preciounidad != null && toNum(inpPrecio?.value, 0) === 0) {
      inpPrecio.value = Number(p.preciounidad).toFixed(2);
    }
    recalc();
    return true;
  }

  prodInput.addEventListener("focus", () => {
    if (prodInput.dataset.typing !== "1" && prodInput.value) prodInput.select();
  });
  prodInput.addEventListener("click", () => {
    if (prodInput.dataset.typing !== "1" && prodInput.value) prodInput.select();
  });
  prodInput.addEventListener("input", () => {
    prodInput.dataset.typing = "1";
  });
  prodInput.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const match = findProductoByQuery(prodInput.value);
    if (match) {
      applyProductoMatch(match);
      setStatus(`Seleccionado: ${match.nombreproducto || match.codigo}`, "ok");
    } else {
      setStatus(`No se encontró producto para "${prodInput.value.trim()}"`, "err");
    }
  });
  prodInput.addEventListener("blur", () => {
    if (prodInput.dataset.typing !== "1") return;
    const match = findProductoByQuery(prodInput.value);
    if (
      match &&
      String(match.nombreproducto || match.codigo).toLowerCase() ===
        prodInput.value.trim().toLowerCase()
    ) {
      applyProductoMatch(match);
    } else {
      prodInput.value = prodInput.dataset.selectedLabel || "";
      prodInput.dataset.typing = "0";
    }
  });

  const editCacheBtn = tr.querySelector(".it-edit-cache");
  if (editCacheBtn) {
    editCacheBtn.addEventListener("click", () => {
      const codigo = codeInput.value;
      if (!codigo) return setStatus("Selecciona un producto primero.", "err");
      const actual = productosMap.get(normCode(codigo)) || { codigo };
      const nuevoNombre = prompt("Nombre del producto:", actual.nombreproducto ?? "");
      if (nuevoNombre === null) return;
      const nuevaMarca = prompt(
        "Marca:",
        actual.marca ?? tr.querySelector(".it-marca")?.textContent ?? ""
      );
      if (nuevaMarca === null) return;
      const nuevoPrecio = toNum(inpPrecio?.value, 0);

      productosList = markProductoDirty(
        {
          codigo,
          nombreproducto: nuevoNombre.trim(),
          marca: nuevaMarca.trim(),
          preciounidad: nuevoPrecio,
        },
        productosList
      );
      productosMap = new Map(productosList.map((p) => [normCode(p.codigo), p]));
      syncProdDatalist();
      if (tr.querySelector(".it-marca")) {
        tr.querySelector(".it-marca").textContent = nuevaMarca.trim();
      }
      prodInput.value = nuevoNombre.trim() || codigo;
      prodInput.dataset.selectedLabel = prodInput.value;
      updateSyncBadge();
      setStatus(
        `Producto ${codigo} actualizado en caché. Pulsa "↻ Catálogo" para subir.`,
        "ok"
      );
    });
  }

  tr.querySelectorAll(
    ".inp-cant, .inp-precio, .inp-desc, .inp-iva, .it-cant, .it-dcto, .it-precio, .it-iva"
  ).forEach((el) => {
    el.addEventListener("input", recalc);
  });

  tr.querySelector(".btn-del").addEventListener("click", () => {
    tr.remove();
    recalc();
  });

  body.appendChild(tr);
  recalc();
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
  addItemRow({});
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
    detalles.forEach((d) => addItemRow(d, fallbackNames));
    if (!detalles.length) addItemRow({});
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

  const items = collectRowItems().filter((r) => r.codigo);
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

  syncProdDatalist();
  syncClienteInfo();
  updateSyncBadge();

  if ($("cotForm")) $("cotForm").addEventListener("submit", handleSubmit);
  if ($("btnGuardar")) $("btnGuardar").addEventListener("click", handleSubmit);
  if ($("idcliente")) $("idcliente").addEventListener("change", syncClienteInfo);

  const addBtn = $("btnAddItem") || $("btnAddRow");
  if (addBtn) addBtn.addEventListener("click", () => addItemRow({}));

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
        syncProdDatalist();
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