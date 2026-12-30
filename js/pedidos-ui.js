/**
 * Controlador de interfaz para Gestión de Pedidos (pedidos.html).
 *
 * Responsabilidad: enlazar el DOM con la capa de datos (pedidos-service.js)
 * y el motor de cálculo (calc-documento.js), manteniendo el estado de pantalla
 * (modo create/edit, catálogos en memoria e historial de navegación).
 */
import { esc, toDisplayDate, toIsoDate } from "./format.js";
import { createPedidosItemsUI } from "./pedidos-items-ui.js";
import {
  loadCatalogs,
  loadPedidoList,
  loadPedido,
  savePedido,
} from "./pedidos-service.js";

// Atajo local para ids esperados por pedidos.html
const $ = (id) => document.getElementById(id);

// Estado en memoria de la vista (se hidrata en initPedidosPage y refreshPedidoSelect)
let clientesMap = new Map();
let itemsUI;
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
  itemsUI.addItemRow({});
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
  detalles.forEach((d) => itemsUI.addItemRow(d, fallbackNames));
  if (!detalles.length) itemsUI.addItemRow({});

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

  const items = itemsUI.collectRowItems().filter((r) => r.codigo);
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
  itemsUI = createPedidosItemsUI({
    body: $("itemsBody"),
    getProductosList: () => catalogs.productosList,
    getProductosMap: () => catalogs.productosMap,
    setStatus,
  });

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

  itemsUI.syncProdDatalist();
  syncClienteInfo();

  $("pedidoForm").addEventListener("submit", handleSubmit);
  $("idcliente").addEventListener("change", syncClienteInfo);
  $("btnAddItem").addEventListener("click", () => itemsUI.addItemRow({}));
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