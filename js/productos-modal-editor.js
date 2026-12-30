/**
 * Modal de alta con insert/upsert por campo + edición inline de tabla para productos-tabla.html.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
import { esc } from "./format.js";

const EDITABLE_COLS = [
  "nombreproducto",
  "categoria",
  "marca",
  "nombrecompania",
  "cantidadporunidad",
  "costo",
  "preciounidad",
  "unidadesenexistencia",
  "unidadesenpedido",
  "suspendido",
  "adicional",
];

let proveedoresCache = null;
let modalEl = null;
let state = {
  insertedCode: null,
  saving: false,
  getAllRows: () => [],
  getCategoriaFiltro: () => "",
  onRowSaved: () => {},
};

const headersJson = {
  apikey: SUPABASE_ANON_KEY,
  Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
  "Content-Type": "application/json",
};

function parseFieldValue(col, raw) {
  const s = String(raw ?? "").trim();
  if (col === "suspendido") return s === "true" || s === "1";
  if (col === "costo" || col === "preciounidad") {
    if (s === "") return null;
    const n = Number(s.replace(",", "."));
    if (!Number.isFinite(n)) throw new Error(`Número inválido en ${col}`);
    return n;
  }
  if (col === "unidadesenexistencia" || col === "unidadesenpedido") {
    if (s === "") return null;
    const n = Number(s);
    if (!Number.isInteger(n)) throw new Error(`Entero inválido en ${col}`);
    return n;
  }
  return s === "" ? null : s;
}

async function loadProveedores() {
  if (proveedoresCache) return proveedoresCache;
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/proveedores?select=nombrecompania&order=nombrecompania.asc`,
    { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` } }
  );
  if (!res.ok) return [];
  const rows = await res.json();
  proveedoresCache = Array.isArray(rows) ? rows.map((r) => r.nombrecompania) : [];
  return proveedoresCache;
}

function setModalStatus(msg, isError = false) {
  const el = modalEl?.querySelector("#pmStatus");
  if (!el) return;
  el.textContent = msg;
  el.style.color = isError ? "#f87171" : "#4ade80";
}

function ensureModal() {
  if (modalEl) return modalEl;

  const style = document.createElement("style");
  style.textContent = `
    #pmBackdrop{position:fixed;inset:0;z-index:50;display:none;align-items:center;justify-content:center;padding:14px;background:rgba(2,6,12,.78)}
    #pmBackdrop.open{display:flex}
    #pmCard{width:100%;max-width:760px;max-height:90vh;overflow:auto;background:#121a24;border:1px solid #263445;border-radius:10px;padding:16px;color:#e6edf5}
    #pmHead{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}
    #pmHead h2{margin:0;font-size:16px}
    #pmClose{background:#0f1720;color:#e6edf5;border:1px solid #263445;border-radius:6px;padding:4px 9px;cursor:pointer;font-weight:700}
    #pmGrid{display:grid;grid-template-columns:repeat(12,1fr);gap:10px}
    .pm-3{grid-column:span 3}.pm-4{grid-column:span 4}.pm-6{grid-column:span 6}.pm-8{grid-column:span 8}
    @media(max-width:720px){.pm-3,.pm-4,.pm-6,.pm-8{grid-column:span 12}}
    #pmGrid label{display:block;font-size:11px;color:#94a3b8;margin-bottom:3px}
    #pmGrid input,#pmGrid select{width:100%;padding:7px 9px;border-radius:6px;border:1px solid #263445;background:#0f1720;color:#e6edf5}
    #pmStatus{margin-top:10px;font-size:12px;min-height:18px}
    .cell-edit{outline:none;cursor:text}
    .cell-edit:focus{background:rgba(37,99,235,.18);box-shadow:inset 0 0 0 1px #60a5fa}
    .cell-select{background:#0f1720;color:#e6edf5;border:1px solid #263445;border-radius:4px;padding:2px 4px;font-size:12px}
  `;
  document.head.appendChild(style);

  const wrap = document.createElement("div");
  wrap.id = "pmBackdrop";
  wrap.innerHTML = `
    <div id="pmCard" role="dialog" aria-modal="true" aria-labelledby="pmTitle">
      <div id="pmHead">
        <h2 id="pmTitle">Nuevo producto (guarda al cambiar campo)</h2>
        <button id="pmClose" type="button" aria-label="Cerrar">✕</button>
      </div>
      <div id="pmGrid">
        <div class="pm-4"><label>Código (PK) *</label><input id="pm_codigo" data-col="codigo" placeholder="Ej. ST017" /></div>
        <div class="pm-8"><label>Nombre</label><input id="pm_nombreproducto" data-col="nombreproducto" /></div>
        <div class="pm-4"><label>Categoría</label><input id="pm_categoria" data-col="categoria" list="pm_dl_cats" /><datalist id="pm_dl_cats"></datalist></div>
        <div class="pm-4"><label>Marca</label><input id="pm_marca" data-col="marca" /></div>
        <div class="pm-4"><label>Proveedor</label><select id="pm_nombrecompania" data-col="nombrecompania"></select></div>
        <div class="pm-3"><label>Costo</label><input id="pm_costo" data-col="costo" type="number" step="0.01" /></div>
        <div class="pm-3"><label>Precio</label><input id="pm_preciounidad" data-col="preciounidad" type="number" step="0.01" /></div>
        <div class="pm-3"><label>Presentación</label><input id="pm_cantidadporunidad" data-col="cantidadporunidad" /></div>
        <div class="pm-3"><label>Estado</label><select id="pm_suspendido" data-col="suspendido"><option value="false">Activo</option><option value="true">Suspendido</option></select></div>
        <div class="pm-3"><label>Existencia</label><input id="pm_unidadesenexistencia" data-col="unidadesenexistencia" type="number" step="1" /></div>
        <div class="pm-3"><label>En pedido</label><input id="pm_unidadesenpedido" data-col="unidadesenpedido" type="number" step="1" /></div>
        <div class="pm-6"><label>Adicional</label><input id="pm_adicional" data-col="adicional" /></div>
      </div>
      <div id="pmStatus"></div>
    </div>
  `;
  document.body.appendChild(wrap);
  modalEl = wrap;

  wrap.querySelector("#pmClose").addEventListener("click", closeModal);
  wrap.addEventListener("click", (e) => {
    if (e.target === wrap) closeModal();
  });

  wrap.querySelectorAll("[data-col]").forEach((input) => {
    input.addEventListener("change", () => handleModalFieldChange(input));
  });

  return modalEl;
}

async function handleModalFieldChange(input) {
  if (state.saving) return;
  const col = input.dataset.col;
  const codigoInput = modalEl.querySelector("#pm_codigo");
  const codigo = (state.insertedCode || codigoInput.value || "").trim();

  if (!codigo) {
    setModalStatus("Escribe primero el Código (PK) para insertar.", true);
    return;
  }

  let val;
  try {
    val = parseFieldValue(col, input.value);
  } catch (err) {
    setModalStatus(err.message, true);
    return;
  }

  state.saving = true;
  try {
    if (!state.insertedCode) {
      const payload = { codigo };
      if (col !== "codigo") payload[col] = val;

      const res = await fetch(`${SUPABASE_URL}/rest/v1/productos`, {
        method: "POST",
        headers: { ...headersJson, Prefer: "return=representation" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);

      const [created] = await res.json();
      const row = created || payload;
      state.insertedCode = row.codigo;
      codigoInput.readOnly = true;
      state.onRowSaved(row, true);
      setModalStatus(`Insertado ${row.codigo} (guardado en BD).`);
    } else {
      if (col === "codigo") return;
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/productos?codigo=eq.${encodeURIComponent(state.insertedCode)}`,
        {
          method: "PATCH",
          headers: { ...headersJson, Prefer: "return=representation" },
          body: JSON.stringify({ [col]: val }),
        }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);

      const [updated] = await res.json();
      const row = updated || { codigo: state.insertedCode, [col]: val };
      state.onRowSaved(row, false);
      setModalStatus(`Actualizado ${col} en ${state.insertedCode}.`);
    }
  } catch (err) {
    setModalStatus(err.message, true);
  } finally {
    state.saving = false;
  }
}

export function closeModal() {
  modalEl?.classList.remove("open");
}

export async function openNuevoProductoModal(opts = {}) {
  state = { ...state, ...opts, insertedCode: null };
  const el = ensureModal();

  el.querySelectorAll("[data-col]").forEach((inp) => {
    inp.value = inp.id === "pm_suspendido" ? "false" : "";
    if (inp.dataset.col === "codigo") inp.readOnly = false;
  });

  const cats = [...new Set(state.getAllRows().map((r) => (r.categoria || "").trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "es", { sensitivity: "base" }));
  el.querySelector("#pm_dl_cats").innerHTML = cats.map((c) => `<option value="${esc(c)}"></option>`).join("");

  const provs = await loadProveedores();
  el.querySelector("#pm_nombrecompania").innerHTML =
    '<option value="">-- Sin proveedor --</option>' +
    provs.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join("");

  const catFiltro = state.getCategoriaFiltro();
  if (catFiltro) el.querySelector("#pm_categoria").value = catFiltro;

  setModalStatus("Al cambiar cualquier campo se inserta/actualiza en Supabase.");
  el.classList.add("open");
  el.querySelector("#pm_codigo").focus();
}

export async function patchProductoCell(codigo, col, rawValue, onStatus) {
  let val;
  try {
    val = parseFieldValue(col, rawValue);
  } catch (err) {
    onStatus?.(err.message, true);
    return null;
  }

  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/productos?codigo=eq.${encodeURIComponent(codigo)}`,
    {
      method: "PATCH",
      headers: { ...headersJson, Prefer: "return=representation" },
      body: JSON.stringify({ [col]: val }),
    }
  );
  if (!res.ok) {
    const msg = `HTTP ${res.status}: ${await res.text()}`;
    onStatus?.(msg, true);
    return null;
  }
  const [updated] = await res.json();
  onStatus?.(`Guardado ${col} de ${codigo}.`, false);
  return updated || { codigo, [col]: val };
}

export function bindEditableTable(tbody, getRows, onRowUpdated, onStatus) {
  loadProveedores();

  tbody.addEventListener("focusin", (e) => {
    const cell = e.target.closest("[data-edit-col]");
    if (cell) cell.dataset.prevVal = cell.tagName === "SELECT" ? cell.value : cell.textContent;
  });

  tbody.addEventListener("change", async (e) => {
    const sel = e.target.closest("select[data-edit-col]");
    if (!sel) return;
    const tr = sel.closest("tr[data-codigo]");
    const codigo = tr?.dataset.codigo;
    const col = sel.dataset.editCol;
    if (!codigo || !col) return;

    const updated = await patchProductoCell(codigo, col, sel.value, onStatus);
    if (updated) onRowUpdated(updated);
    else sel.value = sel.dataset.prevVal ?? "";
  });

  tbody.addEventListener("focusout", async (e) => {
    const cell = e.target.closest("[contenteditable][data-edit-col]");
    if (!cell) return;
    const tr = cell.closest("tr[data-codigo]");
    const codigo = tr?.dataset.codigo;
    const col = cell.dataset.editCol;
    if (!codigo || !col) return;

    const nextText = cell.textContent.trim();
    const prevText = (cell.dataset.prevVal ?? "").trim();
    if (nextText === prevText) return;

    const updated = await patchProductoCell(codigo, col, nextText, onStatus);
    if (updated) {
      onRowUpdated(updated);
    } else {
      cell.textContent = prevText;
    }
  });
}

export { EDITABLE_COLS };