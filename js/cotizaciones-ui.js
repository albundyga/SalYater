/**
 * Controlador de interfaz para Gestión de Cotizaciones (cotizaciones.html).
 *
 * Responsabilidad: conectar el DOM con `cotizaciones-service.js` y el motor
 * de cálculo `calc-documento.js`, conservando el estado de pantalla (modo
 * create/edit, catálogos en memoria, navegación histórica y enlace al PDF).
 */
import { esc } from "./format.js";
import { normCode, calcularTotalesDocumento, toNum } from "./calc-documento.js";
import {
  loadCotizacionCatalogs,
  loadCotizacionList,
  loadCotizacion,
  saveCotizacion,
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
let cotRows = [];
let cotIds = [];
let mode = "create"; // "create" | "edit"

function setStatus(msg) {
  const el = $("status");
  if (el) el.textContent = msg;
}

function getCotSelectEl() {
  return $("cotSelect") || $("selCotizacion");
}

function extractSavedId(result) {
  if (result == null) return null;
  if (typeof result === "object") {
    const raw =
      result.idcotizacion ??
      result.id ??
      result.data?.idcotizacion ??
      null;
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  const num = Number(result);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function setHeaderLock(isEdit) {
  // En edición se bloquea idcliente para mantener coherencia con el historial
  $("idcliente").disabled = isEdit;
  $("idempleado").disabled = false;
  $("fecha").readOnly = false;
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
  const c = clientesMap.get(String($("idcliente").value));
  if ($("cliente_rif")) $("cliente_rif").value = c?.rif || "";
  if ($("cliente_telefono")) $("cliente_telefono").value = c?.telefono || "";
  if ($("cliente_direccion")) $("cliente_direccion").value = c?.direccion || "";
  if ($("cliente_ciudad")) $("cliente_ciudad").value = c?.ciudad || "";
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
  return [...$("itemsBody").querySelectorAll("tr")].map((tr) => ({
    tr,
    codigo: tr.querySelector(".it-codigo").value.trim(),
    cantidad: toNum(tr.querySelector(".inp-cant").value, 0),
    precioventa: toNum(tr.querySelector(".inp-precio").value, 0),
    descuento: toNum(tr.querySelector(".inp-desc").value, 0),
    fraccioniva: toNum(tr.querySelector(".inp-iva").value, 0.16),
  }));
}

function recalc() {
  const rows = collectRowItems();
  const calc = calcularTotalesDocumento(rows, "precioventa");

  rows.forEach((row, idx) => {
    const line = calc.lineas[idx];
    const cell = row.tr.querySelector(".line-sub");
    if (cell && line) cell.textContent = fmt(line.subtotal);
  });

  $("sumSub").textContent = fmt(calc.subtotal);
  $("sumIva").textContent = fmt(calc.iva);
  $("sumTotal").textContent = fmt(calc.total);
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

  // Al editar se respeta el precio guardado en detalles_cotizaciones
  const snapshotPrice =
    item.precioventa != null
      ? Number(item.precioventa)
      : Number(prod?.preciounidad || 0);

  tr.innerHTML = `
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
  const inpPrecio = tr.querySelector(".inp-precio");

  function applyProductoMatch(p) {
    if (!p) return false;
    const label = p.nombreproducto || p.codigo;
    codeInput.value = p.codigo;
    prodInput.value = label;
    prodInput.dataset.selectedLabel = label;
    prodInput.dataset.typing = "0";
    if (p.preciounidad != null) {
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
      setStatus(`Seleccionado: ${match.nombreproducto || match.codigo}`);
    } else {
      setStatus(`No se encontró producto para "${prodInput.value.trim()}"`);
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

  tr.querySelectorAll(".inp-cant, .inp-precio, .inp-desc, .inp-iva").forEach(
    (el) => {
      el.addEventListener("input", recalc);
    }
  );

  tr.querySelector(".btn-del").addEventListener("click", () => {
    tr.remove();
    recalc();
  });

  $("itemsBody").appendChild(tr);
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
  $("idcotizacion").value = "";

  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const yyyy = now.getFullYear();
  $("fecha").value = `${dd}/${mm}/${yyyy}`;

  if ($("condiciones")) $("condiciones").value = "";
  if ($("tiempoentrega")) $("tiempoentrega").value = "";
  if ($("observaciones")) $("observaciones").value = "";
  if ($("tasacambio")) $("tasacambio").value = "1.0000";

  $("itemsBody").innerHTML = "";
  syncClienteInfo();
  syncPdfLink(null);
  addItemRow({});
  updateNavButtons();
  setStatus("Modo: Nueva cotización");
}

async function openCotizacion(idcotizacion) {
  if (!idcotizacion) return;
  setStatus(`Cargando cotización #${idcotizacion}...`);

  const data = await loadCotizacion(idcotizacion);
  if (!data?.cotizacion) return;

  const { cotizacion: c, detalles, fallbackNames } = data;

  mode = "edit";
  setHeaderLock(true);
  $("idcotizacion").value = c.idcotizacion;

  const sel = getCotSelectEl();
  if (sel) {
    sel.value = String(c.idcotizacion);
    sel.dataset.selectedId = String(c.idcotizacion);
  }

  $("idcliente").value = String(c.idcliente ?? "");
  $("idempleado").value = String(c.idempleado ?? "");
  $("fecha").value = toDisplayDate(c.fecha);
  if ($("condiciones")) $("condiciones").value = c.condiciones || "";
  if ($("tiempoentrega")) $("tiempoentrega").value = c.tiempoentrega || "";
  if ($("observaciones")) $("observaciones").value = c.observaciones || "";

  syncClienteInfo();
  syncPdfLink(c.idcotizacion);

  $("itemsBody").innerHTML = "";
  detalles.forEach((d) => addItemRow(d, fallbackNames));
  if (!detalles.length) addItemRow({});

  updateNavButtons();
  setStatus(`Editando cotización #${c.idcotizacion}`);
}

async function stepCotizacion(delta) {
  if (!cotIds.length) return;
  const sel = getCotSelectEl();
  const current = String(sel?.value ?? $("idcotizacion").value ?? "");
  const idx = cotIds.indexOf(current);
  const nextIdx = idx === -1 ? 0 : idx + delta;
  if (nextIdx < 0 || nextIdx >= cotIds.length) return;
  const nextId = cotIds[nextIdx];
  if (sel) sel.value = nextId;
  updateNavButtons();
  await openCotizacion(nextId);
}

async function handleSubmit(e) {
  e.preventDefault();

  const fechaIso = toIsoDate($("fecha").value);
  if (!fechaIso) {
    $("fecha").focus();
    alert("Introduce una fecha válida en formato DD/MM/AAAA.");
    return;
  }

  const items = collectRowItems().filter((r) => r.codigo);
  if (!items.length) {
    alert("Selecciona o busca al menos un producto válido.");
    return;
  }

  try {
    setStatus("Guardando...");
    const result = await saveCotizacion({
      mode,
      idcotizacion: $("idcotizacion").value,
      cabecera: {
        idcliente: $("idcliente").value,
        idempleado: $("idempleado").value,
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

    // Actualiza de inmediato el ID oculto, el selector y el enlace PDF con el ID retornado
    $("idcotizacion").value = String(savedId);
    syncPdfLink(savedId);
    await refreshCotSelect(savedId);
    await openCotizacion(savedId);

    setStatus(
      `Guardada cotización #${savedId} (${result?.lineas_guardadas ?? items.length} líneas)`
    );
  } catch (err) {
    console.error(err);
    setStatus("Error al guardar");
    alert(`No se pudo guardar: ${err.message}`);
  }
}

export async function initCotizacionesPage() {
  if (typeof window.renderHomeButton === "function") {
    window.renderHomeButton("#barra-acciones-cotizacion");
  }

  const catalogs = await loadCotizacionCatalogs();
  clientesMap = catalogs.clientesMap;
  productosList = catalogs.productosList;
  productosMap = catalogs.productosMap;

  $("idcliente").innerHTML = catalogs.clientes
    .map(
      (c) =>
        `<option value="${esc(c.idcliente)}">${esc(
          c.nombrecompania
        )} (${esc(c.idcliente)})</option>`
    )
    .join("");

  $("idempleado").innerHTML = catalogs.empleados
    .map(
      (emp) =>
        `<option value="${esc(emp.idempleado)}">${esc(emp.nombre)}</option>`
    )
    .join("");

  syncProdDatalist();
  syncClienteInfo();

  $("cotForm").addEventListener("submit", handleSubmit);
  $("idcliente").addEventListener("change", syncClienteInfo);
  $("btnAddItem").addEventListener("click", () => addItemRow({}));
  $("btnNuevo").addEventListener("click", resetToNew);

  const sel = getCotSelectEl();
  if (sel) {
    sel.addEventListener("change", (ev) => openCotizacion(ev.target.value));
  }

  if ($("btnPrev")) $("btnPrev").addEventListener("click", () => stepCotizacion(-1));
  if ($("btnNext")) $("btnNext").addEventListener("click", () => stepCotizacion(1));
  if ($("tasacambio")) {
    $("tasacambio").addEventListener("input", () => syncPdfLink());
  }
  if ($("tasaPdf")) {
    $("tasaPdf").addEventListener("input", () => syncPdfLink());
  }

  await refreshCotSelect();
  resetToNew();
}