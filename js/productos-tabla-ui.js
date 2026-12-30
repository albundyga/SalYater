/**
 * Controlador de tabla completa, filtros, ordenamiento y edición para productos-tabla.html.
 *
 * Reutiliza:
 * - `./js/sb.js` para consultas REST a Supabase.
 * - `./js/format.js` (`esc`) para escapado seguro en HTML.
 * - `./js/productos-modal-editor.js` (cargado bajo demanda) para el modal de alta y edición inline.
 */
import { esc } from "./format.js";
import { fetchAllPages } from "./paginated-query.js";
import { createProductoSearchIndex } from "./productos-search.js";

const COLS = [
  "codigo",
  "categoria",
  "nombreproducto",
  "marca",
  "nombrecompania",
  "costo",
  "preciounidad",
  "cantidadporunidad",
  "unidadesenexistencia",
  "unidadesenpedido",
  "suspendido",
  "adicional",
];

const $ = (id) => document.getElementById(id);

/**
 * Formatea un valor numérico en estilo es-VE para referencia visual.
 * @param {number|string|null|undefined} v
 * @returns {string}
 */
function fmtNum(v) {
  if (v == null || v === "") return "";
  const n = Number(String(v).replace(/\s+/g, "").replace(",", "."));
  if (!Number.isFinite(n)) return String(v);
  return n.toLocaleString("es-VE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Descarga todos los productos en bloques de 1000 filas (sin columna bytea `imagen`).
 * @param {(count: number) => void} [onProgress]
 * @returns {Promise<Array<Object>>}
 */
async function fetchAllProductos(onProgress) {
  const select = COLS.join(",");
  return fetchAllPages(
    `productos?select=${select}&order=codigo.asc`,
    { onProgress }
  );
}

/**
 * Inicializa la vista de tabla completa de productos.
 */
export async function initProductosTablaPage() {
  let allRows = [];
  let filteredRows = [];
  const SEARCH_FIELDS = [
    "codigo",
    "nombreproducto",
    "marca",
    "nombrecompania",
    "adicional",
  ];
  let productoSearchIndex = createProductoSearchIndex(allRows, SEARCH_FIELDS);
  let sortCol = "codigo";
  let sortDir = "asc"; // "asc" | "desc"
  let sortType = "text";
  let page = 1;
  let editorMod = null;
  let tableBound = false;

  const getEditor = async () => {
    if (!editorMod) editorMod = await import("./productos-modal-editor.js");
    return editorMod;
  };

  const setStatusMsg = (msg, isErr = false) => {
    const el = $("statusText");
    if (!el) return;
    el.textContent = msg;
    el.style.color = isErr ? "var(--danger, #f87171)" : "var(--muted, #94a3b8)";
  };

  const populateCategorias = (rows) => {
    const sel = $("selCategoria");
    const prev = sel.value;
    const cats = [
      ...new Set(rows.map((r) => (r.categoria || "").trim()).filter(Boolean)),
    ].sort((a, b) => a.localeCompare(b, "es", { sensitivity: "base" }));

    sel.innerHTML =
      `<option value="">Todas (${cats.length})</option>` +
      cats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
    if (cats.includes(prev)) sel.value = prev;
  };

  const compareRows = (a, b) => {
    const va = a[sortCol];
    const vb = b[sortCol];
    let cmp = 0;

    if (va == null && vb == null) cmp = 0;
    else if (va == null) cmp = 1;
    else if (vb == null) cmp = -1;
    else if (sortType === "number") cmp = Number(va) - Number(vb);
    else if (sortType === "bool") cmp = Number(Boolean(va)) - Number(Boolean(vb));
    else {
      cmp = String(va).localeCompare(String(vb), "es", {
        sensitivity: "base",
        numeric: true,
      });
    }
    return sortDir === "asc" ? cmp : -cmp;
  };

  const updateSortIndicators = () => {
    document.querySelectorAll("#theadRow th").forEach((th) => {
      const ind = th.querySelector(".sort-ind");
      if (!ind) return;
      ind.textContent =
        th.dataset.col === sortCol ? (sortDir === "asc" ? "▲" : "▼") : "";
    });
  };

  const getPageSize = () => {
    const sizeVal = $("selPageSize").value;
    return sizeVal === "all" ? Math.max(filteredRows.length, 1) : Number(sizeVal);
  };

  const renderTable = () => {
    const pageSize = getPageSize();
    const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
    if (page > totalPages) page = totalPages;

    const start = (page - 1) * pageSize;
    const slice = filteredRows.slice(start, start + pageSize);

    $("tbodyProductos").innerHTML = slice.length
      ? slice
          .map(
            (r) => `
        <tr data-codigo="${esc(r.codigo)}">
          <td><a class="code-link" href="./productos.html?codigo=${encodeURIComponent(r.codigo)}">${esc(r.codigo)}</a></td>
          <td class="desc-cell cell-edit" contenteditable="true" data-edit-col="nombreproducto">${esc(r.nombreproducto || "")}</td>
          <td class="cell-edit" contenteditable="true" data-edit-col="categoria">${esc(r.categoria || "")}</td>
          <td class="cell-edit" contenteditable="true" data-edit-col="marca">${esc(r.marca || "")}</td>
          <td class="cell-edit" contenteditable="true" data-edit-col="nombrecompania">${esc(r.nombrecompania || "")}</td>
          <td class="cell-edit" contenteditable="true" data-edit-col="cantidadporunidad">${esc(r.cantidadporunidad || "")}</td>
          <td class="num cell-edit" contenteditable="true" data-edit-col="costo">${esc(r.costo ?? "")}</td>
          <td class="num cell-edit" contenteditable="true" data-edit-col="preciounidad">${esc(r.preciounidad ?? "")}</td>
          <td class="num cell-edit" contenteditable="true" data-edit-col="unidadesenexistencia">${r.unidadesenexistencia ?? ""}</td>
          <td class="num cell-edit" contenteditable="true" data-edit-col="unidadesenpedido">${r.unidadesenpedido ?? ""}</td>
          <td>
            <select class="cell-select" data-edit-col="suspendido">
              <option value="false" ${!r.suspendido ? "selected" : ""}>Activo</option>
              <option value="true" ${r.suspendido ? "selected" : ""}>Suspendido</option>
            </select>
          </td>
          <td class="desc-cell cell-edit" contenteditable="true" data-edit-col="adicional">${esc(r.adicional || "")}</td>
        </tr>
      `
          )
          .join("")
      : `<tr><td colspan="12" style="text-align:center;opacity:.7;padding:18px;">Sin resultados</td></tr>`;

    $("pageInfo").textContent = `Página ${page} / ${totalPages}`;
    $("btnFirst").disabled = page <= 1;
    $("btnPrev").disabled = page <= 1;
    $("btnNext").disabled = page >= totalPages;
    $("btnLast").disabled = page >= totalPages;

    setStatusMsg(
      `Mostrando ${slice.length} de ${filteredRows.length} filtrados (${allRows.length} total en BD) · Ref. precio: ${fmtNum(slice[0]?.preciounidad || 0)}`
    );
  };

  const applyFiltersAndSort = () => {
    const q = $("txtBuscar").value.trim().toLowerCase();
    const cat = $("selCategoria").value;
    const estado = $("selEstado").value;

    const searchResults = q ? productoSearchIndex.search(q) : allRows;
    filteredRows = searchResults.filter((r) => {
      if (cat && (r.categoria || "").trim() !== cat) return false;
      if (estado === "active" && Boolean(r.suspendido)) return false;
      if (estado === "suspended" && !Boolean(r.suspendido)) return false;
      return true;
    });

    filteredRows.sort(compareRows);
    updateSortIndicators();
    renderTable();
  };

  const bindTableEditing = async () => {
    if (tableBound) return;
    const mod = await getEditor();
    if (typeof mod.bindEditableTable !== "function") return;
    mod.bindEditableTable(
      $("tbodyProductos"),
      () => allRows,
      (updated) => {
        const idx = allRows.findIndex((r) => r.codigo === updated.codigo);
        if (idx >= 0) {
          allRows[idx] = { ...allRows[idx], ...updated };
          productoSearchIndex = createProductoSearchIndex(allRows, SEARCH_FIELDS);
        }
      },
      (msg, isErr) => setStatusMsg(msg, isErr)
    );
    tableBound = true;
  };

  const loadAndRender = async () => {
    try {
      allRows = await fetchAllProductos((count) =>
        setStatusMsg(`Cargando productos... (${count} registros)`)
      );
      productoSearchIndex = createProductoSearchIndex(allRows, SEARCH_FIELDS);
      populateCategorias(allRows);
      page = 1;
      applyFiltersAndSort();
      await bindTableEditing();
    } catch (err) {
      console.error(err);
      setStatusMsg(`Error al cargar: ${err.message}`, true);
    }
  };

  if (typeof window.renderHomeButton === "function") {
    window.renderHomeButton();
  }

  $("btnAgregar").addEventListener("click", async () => {
    const mod = await getEditor();
    mod.openNuevoProductoModal({
      getAllRows: () => allRows,
      getCategoriaFiltro: () => $("selCategoria").value,
      onRowSaved: (row, isNew) => {
        const idx = allRows.findIndex((r) => r.codigo === row.codigo);
        if (idx >= 0) allRows[idx] = { ...allRows[idx], ...row };
        else if (isNew) allRows.push(row);
        productoSearchIndex = createProductoSearchIndex(allRows, SEARCH_FIELDS);
        populateCategorias(allRows);
        applyFiltersAndSort();
      },
    });
  });

  document.querySelectorAll("#theadRow th").forEach((th) => {
    th.addEventListener("click", () => {
      const col = th.dataset.col;
      const type = th.dataset.type || "text";
      if (sortCol === col) {
        sortDir = sortDir === "asc" ? "desc" : "asc";
      } else {
        sortCol = col;
        sortType = type;
        sortDir = "asc";
      }
      page = 1;
      applyFiltersAndSort();
    });
  });

  ["txtBuscar", "selCategoria", "selEstado"].forEach((id) => {
    $(id).addEventListener("input", () => {
      page = 1;
      applyFiltersAndSort();
    });
    $(id).addEventListener("change", () => {
      page = 1;
      applyFiltersAndSort();
    });
  });

  $("selPageSize").addEventListener("change", () => {
    page = 1;
    renderTable();
  });

  $("btnLimpiar").addEventListener("click", () => {
    $("txtBuscar").value = "";
    $("selCategoria").value = "";
    $("selEstado").value = "all";
    page = 1;
    applyFiltersAndSort();
  });

  $("btnRecargar").addEventListener("click", loadAndRender);
  $("btnFirst").addEventListener("click", () => {
    page = 1;
    renderTable();
  });
  $("btnPrev").addEventListener("click", () => {
    page = Math.max(1, page - 1);
    renderTable();
  });
  $("btnNext").addEventListener("click", () => {
    page += 1;
    renderTable();
  });
  $("btnLast").addEventListener("click", () => {
    page = Math.max(1, Math.ceil(filteredRows.length / getPageSize()));
    renderTable();
  });

  await loadAndRender();
}