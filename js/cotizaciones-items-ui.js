import { esc, fmtMoney as fmt } from "./format.js";
import { normCode, calcularTotalesDocumento, toNum } from "./calc-documento.js";
import { MAX_SMALLINT } from "./limits.js";
import { findProductoByQuery } from "./productos-search.js";
import { markProductoDirty } from "./cotizaciones-service.js";

export function createCotizacionesItemsUI({
  getBody,
  getProductosList,
  setProductosList,
  getProductosMap,
  setProductosMap,
  setStatus,
  updateSyncBadge,
}) {
  function syncProdDatalist() {
    const dl = document.getElementById("prodOptionsList");
    if (!dl) return;
    dl.innerHTML = getProductosList()
      .map((p) => `<option value="${esc(p.nombreproducto || p.codigo)}"></option>`)
      .join("");
  }

  function collectRowItems() {
    const body = getBody();
    if (!body) return [];

    return [...body.querySelectorAll("tr")].map((tr) => {
      const codigo = (tr.querySelector(".it-codigo")?.value || "").trim();
      const cantidad = toNum(tr.querySelector(".inp-cant, .it-cant")?.value, 0);
      const precio = toNum(tr.querySelector(".inp-precio, .it-precio")?.value, 0);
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

    const setText = (ids, value) => {
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el) el.textContent = fmt(value);
      }
    };
    setText(["sumSub", "tSubtotal"], calc.subtotal);
    setText(["sumIva", "tIva"], calc.iva);
    setText(["sumTotal", "tTotal"], calc.total);
  }

  function addItemRow(item = {}, fallbackNames = new Map()) {
    const body = getBody();
    if (!body) return;

    const tr = document.createElement("tr");
    const targetCode = normCode(item.codigo);
    const productosMap = getProductosMap();
    const producto = targetCode ? productosMap.get(targetCode) : null;
    const fallbackLabel =
      fallbackNames.get(targetCode) || item.nombreproducto || targetCode;
    const initialLabel = producto
      ? producto.nombreproducto || producto.codigo
      : targetCode
        ? fallbackLabel
        : "";

    const snapshotPrice =
      item.precioventa != null
        ? Number(item.precioventa)
        : Number(producto?.preciounidad || 0);

    const hasDctoCol = Boolean(
      body.closest("table")?.querySelector(".it-dcto") ||
        document.getElementById("tbodyItems")
    );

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
        <td class="it-marca" data-label="Marca">${esc(producto?.marca ?? "")}</td>
        <td data-label="Cant."><input type="number" class="it-cant inp-cant num" step="1" min="1" max="${MAX_SMALLINT}" value="${item.cantidad ?? 1}" required /></td>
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
        <td><input type="number" class="inp-cant" step="1" min="1" max="${MAX_SMALLINT}" value="${item.cantidad ?? 1}" required /></td>
        <td><input type="number" class="inp-precio" step="0.01" min="0" value="${snapshotPrice.toFixed(2)}" required /></td>
        <td><input type="number" class="inp-desc" step="0.01" min="0" value="${item.descuento ?? 0}" /></td>
        <td><input type="number" class="inp-iva" step="0.01" min="0" max="1" value="${item.fraccioniva ?? 0.16}" /></td>
        <td class="num line-sub">0,00</td>
        <td><button type="button" class="ghost btn-del">✕</button></td>
      `;

    const prodInput = tr.querySelector(".it-prod");
    const codeInput = tr.querySelector(".it-codigo");
    const inpPrecio = tr.querySelector(".inp-precio, .it-precio");

    function applyProductoMatch(match) {
      if (!match) return false;
      const label = match.nombreproducto || match.codigo;
      codeInput.value = match.codigo;
      prodInput.value = label;
      prodInput.dataset.selectedLabel = label;
      prodInput.dataset.typing = "0";
      const marcaCell = tr.querySelector(".it-marca");
      if (marcaCell) marcaCell.textContent = match.marca ?? "";
      if (match.preciounidad != null && toNum(inpPrecio?.value, 0) === 0) {
        inpPrecio.value = Number(match.preciounidad).toFixed(2);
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
      const match = findProductoByQuery(getProductosList(), prodInput.value);
      if (match) {
        applyProductoMatch(match);
        setStatus(`Seleccionado: ${match.nombreproducto || match.codigo}`, "ok");
      } else {
        setStatus(`No se encontró producto para "${prodInput.value.trim()}"`, "err");
      }
    });
    prodInput.addEventListener("blur", () => {
      if (prodInput.dataset.typing !== "1") return;
      const match = findProductoByQuery(getProductosList(), prodInput.value);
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
        const actual = getProductosMap().get(normCode(codigo)) || { codigo };
        const nuevoNombre = prompt("Nombre del producto:", actual.nombreproducto ?? "");
        if (nuevoNombre === null) return;
        const nuevaMarca = prompt(
          "Marca:",
          actual.marca ?? tr.querySelector(".it-marca")?.textContent ?? ""
        );
        if (nuevaMarca === null) return;
        const nuevoPrecio = toNum(inpPrecio?.value, 0);

        const productosList = markProductoDirty(
          {
            codigo,
            nombreproducto: nuevoNombre.trim(),
            marca: nuevaMarca.trim(),
            preciounidad: nuevoPrecio,
          },
          getProductosList()
        );
        setProductosList(productosList);
        setProductosMap(new Map(productosList.map((p) => [normCode(p.codigo), p])));
        syncProdDatalist();
        const marcaCell = tr.querySelector(".it-marca");
        if (marcaCell) marcaCell.textContent = nuevaMarca.trim();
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
    ).forEach((el) => el.addEventListener("input", recalc));
    tr.querySelector(".btn-del").addEventListener("click", () => {
      tr.remove();
      recalc();
    });

    body.appendChild(tr);
    recalc();
  }

  return { syncProdDatalist, collectRowItems, addItemRow };
}
