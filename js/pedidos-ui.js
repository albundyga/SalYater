/**
 * Controlador de interfaz para Gestión de Pedidos (pedidos.html).
 *
 * Responsabilidad: enlazar el DOM con la capa de datos (pedidos-service.js)
 * y el motor de cálculo (calc-documento.js), manteniendo el estado de pantalla
 * (modo create/edit, catálogos en memoria e historial de navegación).
 */
import { esc } from "./format.js";
import { normCode, calcularTotalesDocumento, toNum } from "./calc-documento.js";
import {
  loadCatalogs,
  loadPedidoList,
  loadPedido,
  savePedido,
} from "./pedidos-service.js";

// Atajo local para ids esperados por pedidos.html
const $ = (id) => document.getElementById(id);

// Formato visual en divisas para la grilla y totales (no se usa para calcular)
const fmt = (n) =>
  Number(n || 0).toLocaleString("es-VE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

// Estado en memoria de la vista (se hidrata en initPedidosPage y refreshPedidoSelect)
let clientesMap = new Map();
let productosList = [];
let productosMap = new Map();
let pedidoIds = [];
let mode = "create"; // "create" | "edit" — define si idcliente se bloquea y si p_idpedido va en null

function setStatus(msg) {
  const el = $("status");
  if (el) el.textContent = msg;
}

function setHeaderLock(isEdit) {
  // En edición se bloquea idcliente para evitar inconsistencias con el historial/PK
  $("idcliente").disabled = isEdit;
  $("idempleado").disabled = false;
  $("fecha").readOnly = false;
}

function updateNavButtons() {
  const sel = $("pedidoSelect");
  const idx = pedidoIds.indexOf(String(sel.value));
  $("btnPrev").disabled = pedidoIds.length === 0 || idx <= 0;
  $("btnNext").disabled =
    pedidoIds.length === 0 || idx === -1 || idx >= pedidoIds.length - 1;
}

function syncClienteInfo() {
  const c = clientesMap.get(String($("idcliente").value));
  $("cliente_rif").value = c?.rif || "";
  $("cliente_telefono").value = c?.telefono || "";
  $("cliente_direccion").value = c?.direccion || "";
}

function syncProdDatalist() {
  const dl = $("prodOptionsList");
  if (!dl) return;
  dl.innerHTML = productosList
    .map((p) => `<option value="${esc(p.nombreproducto || p.codigo)}"></option>`)
    .join("");
}

/**
 * Busca un producto por coincidencia exacta, prefijo o subcadena.
 * Se prioriza exactitud/prefijo para que Enter seleccione el ítem más probable al escribir.
 */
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
  // Validación estricta de calendario (rechaza p. ej. 31/02/2026)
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

/**
 * Crea una fila de detalle y configura su autocompletado.
 * Respeta el precio guardado en el pedido (snapshotPrice) al editar, y usa
 * fallbackNames si un código histórico ya no figura en el catálogo activo.
 */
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
    <td><input type="number" class="inp-cant" step="0.01" min="0.01" value="${item.cantidad ?? 1}" required /></td>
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

  // data-typing evita sobrescribir el texto mientras el usuario escribe antes de confirmar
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
      // Restaura la última selección válida si el usuario abandona un texto ambiguo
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

async function refreshPedidoSelect(selectId = null) {
  const { rows, ids } = await loadPedidoList(300);
  pedidoIds = ids;
  $("pedidoSelect").innerHTML = rows
    .map(
      (r) =>
        `<option value="${esc(r.idpedido)}">#${esc(r.idpedido)}${
          r.factura ? ` (Fac ${esc(r.factura)})` : ""
        }</option>`
    )
    .join("");
  if (selectId) $("pedidoSelect").value = String(selectId);
  updateNavButtons();
}

function resetToNew() {
  mode = "create";
  setHeaderLock(false);
  $("idpedido").value = "";

  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const yyyy = now.getFullYear();
  $("fecha").value = `${dd}/${mm}/${yyyy}`;

  $("factura").value = "";
  $("tasacambio").value = "1.0000";
  $("cancelado").value = "false";
  $("observaciones").value = "";
  $("linkFormaLibre").href = "./forma-libre.html";
  $("itemsBody").innerHTML = "";

  syncClienteInfo();
  addItemRow({});
  updateNavButtons();
  setStatus("Modo: Nuevo pedido");
}

async function openPedido(idpedido) {
  if (!idpedido) return;
  setStatus(`Cargando pedido #${idpedido}...`);

  const data = await loadPedido(idpedido);
  if (!data?.pedido) return;

  const { pedido: p, detalles, fallbackNames } = data;

  mode = "edit";
  setHeaderLock(true);
  $("idpedido").value = p.idpedido;
  $("pedidoSelect").value = String(p.idpedido);
  $("idcliente").value = String(p.idcliente ?? "");
  $("idempleado").value = String(p.idempleado ?? "");
  $("fecha").value = toDisplayDate(p.fecha);
  $("factura").value = p.factura ?? "";
  $("tasacambio").value = p.tasacambio ?? 1;
  $("cancelado").value = String(Boolean(p.cancelado));
  $("observaciones").value = p.observaciones || "";
  // Propagar el idpedido al enlace de impresión permite abrir el documento exacto
  $("linkFormaLibre").href = `./forma-libre.html?idpedido=${encodeURIComponent(
    p.idpedido
  )}`;

  syncClienteInfo();

  $("itemsBody").innerHTML = "";
  detalles.forEach((d) => addItemRow(d, fallbackNames));
  if (!detalles.length) addItemRow({});

  updateNavButtons();
  setStatus(`Editando pedido #${p.idpedido}`);
}

async function stepPedido(delta) {
  if (!pedidoIds.length) return;
  const current = String($("pedidoSelect").value);
  const idx = pedidoIds.indexOf(current);
  const nextIdx = idx === -1 ? 0 : idx + delta;
  if (nextIdx < 0 || nextIdx >= pedidoIds.length) return;
  const nextId = pedidoIds[nextIdx];
  $("pedidoSelect").value = nextId;
  updateNavButtons();
  await openPedido(nextId);
}

/**
 * Valida la entrada mínima en cliente y delega el guardado atómico a savePedido()
 * (RPC guardar_pedido_con_detalles). Tras guardar, rehidrata selector y vista.
 */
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
    const result = await savePedido({
      mode,
      idpedido: $("idpedido").value,
      cabecera: {
        idcliente: $("idcliente").value,
        idempleado: $("idempleado").value,
        fecha: fechaIso,
        factura: $("factura").value,
        tasacambio: $("tasacambio").value,
        cancelado: $("cancelado").value === "true",
        observaciones: $("observaciones").value,
      },
      items,
    });

    const savedId = result?.idpedido ?? Number($("idpedido").value);
    await refreshPedidoSelect(savedId);
    await openPedido(savedId);
    setStatus(
      `Guardado pedido #${savedId} (${result?.lineas_guardadas ?? items.length} líneas)`
    );
  } catch (err) {
    console.error(err);
    setStatus("Error al guardar");
    alert(`No se pudo guardar: ${err.message}`);
  }
}

/** Punto de entrada invocado desde pedidos.html. */
export async function initPedidosPage() {
  if (typeof window.renderHomeButton === "function") {
    window.renderHomeButton("#barra-acciones-pedido");
  }

  const catalogs = await loadCatalogs();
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

  $("pedidoForm").addEventListener("submit", handleSubmit);
  $("idcliente").addEventListener("change", syncClienteInfo);
  $("btnAddItem").addEventListener("click", () => addItemRow({}));
  $("btnNuevo").addEventListener("click", resetToNew);
  $("pedidoSelect").addEventListener("change", (ev) =>
    openPedido(ev.target.value)
  );
  $("btnPrev").addEventListener("click", () => stepPedido(-1));
  $("btnNext").addEventListener("click", () => stepPedido(1));

  const qsId = new URLSearchParams(location.search).get("idpedido")?.trim();
  await refreshPedidoSelect(qsId || null);

  if (qsId) {
    // Si el pedido es más antiguo que el límite de 300 del selector, lo agregamos
    if (!pedidoIds.includes(qsId)) {
      const opt = document.createElement("option");
      opt.value = qsId;
      opt.textContent = `#${qsId}`;
      $("pedidoSelect").appendChild(opt);
      pedidoIds.push(qsId);
    }
    $("pedidoSelect").value = qsId;
    await openPedido(qsId);
  } else {
    resetToNew();
  }
}