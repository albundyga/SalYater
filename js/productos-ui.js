/**
 * Controlador de interfaz para Gestión de Productos (productos-ui.js).
 */
import { esc } from "./format.js";
import {
  buildProductoPayload,
  loadProductosCatalog,
  saveProducto,
} from "./productos-service.js";
import { createProductoSearchIndex } from "./productos-search.js";

const $ = (id) => document.getElementById(id);

const SEARCH_FIELDS = [
  "codigo",
  "nombreproducto",
  "marca",
  "categoria",
  "nombrecompania",
];

let allProductos = [];
let filteredProductos = [];
let productoSearchIndex = createProductoSearchIndex([], SEARCH_FIELDS);
let proveedores = [];
let currentId = null;

function setStatus(msg, type = "") {
  const el = $("status");
  if (!el) return;
  el.textContent = msg || "";
  el.className = type ? `status ${type}` : "status";
}

function updateModoBadge() {
  const badge = $("modoBadge");
  if (!badge) return;
  badge.textContent =
    currentId === null
      ? "Modo: Nuevo producto"
      : `Editando: ${currentId} (${allProductos.length} reg.)`;
}

function fillProveedoresSelect(currentVal = "") {
  const sel = $("nombrecompania");
  const names = proveedores.map((p) => p.nombrecompania);
  const opts = ['<option value="">-- Sin proveedor --</option>'];

  for (const name of names) {
    const selected = name === currentVal ? "selected" : "";
    opts.push(`<option value="${esc(name)}" ${selected}>${esc(name)}</option>`);
  }
  if (currentVal && !names.includes(currentVal)) {
    opts.push(
      `<option value="${esc(currentVal)}" selected>${esc(currentVal)} (histórico)</option>`
    );
  }
  sel.innerHTML = opts.join("");
}

function renderSelect() {
  const sel = $("selProducto");
  sel.innerHTML = filteredProductos
    .map(
      (p) =>
        `<option value="${esc(p.codigo)}">${esc(
          p.nombreproducto || p.codigo
        )} (${esc(p.codigo)})</option>`
    )
    .join("");

  if (currentId != null && filteredProductos.some((p) => p.codigo === currentId)) {
    sel.value = currentId;
  }
  updateNavButtons();
}

function updateNavButtons() {
  const idx = filteredProductos.findIndex((p) => p.codigo === currentId);
  $("btnPrev").disabled = idx <= 0;
  $("btnNext").disabled = idx === -1 || idx >= filteredProductos.length - 1;
}

function applyFilter() {
  const q = $("txtBuscar").value.trim().toLowerCase();
  filteredProductos = productoSearchIndex.search(q);
  renderSelect();
}

function fillForm(p = {}) {
  $("codigo").value = p.codigo ?? "";
  $("categoria").value = p.categoria ?? "";
  $("nombreproducto").value = p.nombreproducto ?? "";
  $("marca").value = p.marca ?? "";
  fillProveedoresSelect(p.nombrecompania ?? "");
  $("costo").value = p.costo ?? "";
  $("preciounidad").value = p.preciounidad ?? "";
  $("cantidadporunidad").value = p.cantidadporunidad ?? "";
  $("unidadesenexistencia").value = p.unidadesenexistencia ?? "";
  $("unidadesenpedido").value = p.unidadesenpedido ?? "";
  $("suspendido").value = p.suspendido ? "true" : "false";
  $("adicional").value = p.adicional ?? "";
}

function setEditMode(isNew) {
  currentId = isNew ? null : $("codigo").value;
  $("codigo").readOnly = !isNew;
  updateModoBadge();
  updateNavButtons();
}

function selectProducto(prod) {
  if (!prod) return;
  fillForm(prod);
  currentId = prod.codigo;
  setEditMode(false);
  $("selProducto").value = prod.codigo;
}

function startNuevo() {
  setStatus("");
  fillForm({ suspendido: false });
  currentId = null;
  setEditMode(true);
  $("codigo").focus();
}

function readFormValues() {
  return {
    codigo: $("codigo").value,
    categoria: $("categoria").value,
    nombreproducto: $("nombreproducto").value,
    marca: $("marca").value,
    nombrecompania: $("nombrecompania").value,
    costo: $("costo").value,
    preciounidad: $("preciounidad").value,
    cantidadporunidad: $("cantidadporunidad").value,
    unidadesenexistencia: $("unidadesenexistencia").value,
    unidadesenpedido: $("unidadesenpedido").value,
    suspendido: $("suspendido").value === "true",
    adicional: $("adicional").value,
  };
}

async function handleSubmit(e) {
  e.preventDefault();
  setStatus("");
  try {
    const payload = buildProductoPayload(readFormValues());
    const isNew = currentId === null;
    const savedId = await saveProducto({
      isNew,
      currentId,
      payload,
    });
    await loadData(savedId);
    setStatus(
      isNew
        ? `Producto "${savedId}" creado.`
        : `Producto "${savedId}" actualizado.`,
      "ok"
    );
  } catch (err) {
    setStatus(err.message, "err");
  }
}

async function stepProducto(delta) {
  const idx = filteredProductos.findIndex((p) => p.codigo === currentId);
  const nextIdx = idx + delta;
  if (nextIdx < 0 || nextIdx >= filteredProductos.length) return;
  setStatus("");
  selectProducto(filteredProductos[nextIdx]);
}

async function loadData(selectId = null, statusMessage = null) {
  const data = await loadProductosCatalog((count) => {
    setStatus(`Cargando catálogo... (${count} productos)`);
  });
  proveedores = data.proveedores;
  allProductos = data.productos;
  productoSearchIndex = createProductoSearchIndex(allProductos, SEARCH_FIELDS);
  applyFilter();

  const target = selectId ?? currentId ?? filteredProductos[0]?.codigo ?? null;
  if (target) {
    const found =
      allProductos.find((p) => p.codigo === target) ||
      allProductos.find(
        (p) => String(p.codigo).toLowerCase() === String(target).toLowerCase()
      );
    if (found) {
      selectProducto(found);
      if (statusMessage) setStatus(statusMessage, "ok");
      return;
    }
  }
  startNuevo();
}

export async function initProductosPage() {
  if (typeof window.renderHomeButton === "function") {
    window.renderHomeButton("#homeSlot");
  }

  $("txtBuscar").addEventListener("input", applyFilter);
  $("selProducto").addEventListener("change", (e) => {
    const found = allProductos.find((p) => p.codigo === e.target.value);
    if (!found) return;
    setStatus("");
    selectProducto(found);
  });
  $("btnNuevo").addEventListener("click", startNuevo);
  $("productoForm").addEventListener("submit", handleSubmit);
  $("btnRecargar").addEventListener("click", async () => {
    try {
      await loadData(currentId, "Productos recargados desde Supabase.");
    } catch (err) {
      setStatus(err.message, "err");
    }
  });
  $("btnPrev").addEventListener("click", () => stepProducto(-1));
  $("btnNext").addEventListener("click", () => stepProducto(1));

  try {
    const params = new URLSearchParams(location.search);
    const qsId = (params.get("codigo") || params.get("codigos") || "").trim() || null;
    await loadData(qsId);
  } catch (err) {
    setStatus(err.message, "err");
  }
}