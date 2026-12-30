import { esc, fmtMoney as fmt } from "./format.js";
import { normCode, calcularTotalesDocumento, toNum } from "./calc-documento.js";
import { findProductoByQuery } from "./productos-search.js";

export function createPedidosItemsUI({
  body,
  getProductosList,
  getProductosMap,
  setStatus,
}) {
  function syncProdDatalist() {
    const dl = document.getElementById("prodOptionsList");
    if (!dl) return;
    dl.innerHTML = getProductosList()
      .map((p) => `<option value="${esc(p.nombreproducto || p.codigo)}"></option>`)
      .join("");
  }

  function collectRowItems() {
    return [...body.querySelectorAll("tr")].map((tr) => ({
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

    document.getElementById("sumSub").textContent = fmt(calc.subtotal);
    document.getElementById("sumIva").textContent = fmt(calc.iva);
    document.getElementById("sumTotal").textContent = fmt(calc.total);
  }

  function addItemRow(item = {}, fallbackNames = new Map()) {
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

    function applyProductoMatch(producto) {
      if (!producto) return false;
      const label = producto.nombreproducto || producto.codigo;
      codeInput.value = producto.codigo;
      prodInput.value = label;
      prodInput.dataset.selectedLabel = label;
      prodInput.dataset.typing = "0";
      if (producto.preciounidad != null) {
        inpPrecio.value = Number(producto.preciounidad).toFixed(2);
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
        setStatus(`Seleccionado: ${match.nombreproducto || match.codigo}`);
      } else {
        setStatus(`No se encontró producto para "${prodInput.value.trim()}"`);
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

    tr.querySelectorAll(".inp-cant, .inp-precio, .inp-desc, .inp-iva").forEach(
      (el) => el.addEventListener("input", recalc)
    );
    tr.querySelector(".btn-del").addEventListener("click", () => {
      tr.remove();
      recalc();
    });

    body.appendChild(tr);
    recalc();
  }

  return { syncProdDatalist, collectRowItems, addItemRow };
}
