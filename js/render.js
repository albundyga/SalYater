import { fmtMoney } from "./mapper.js";

function escapeHtml(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderBloque1(header) {
  Object.entries(header).forEach(([id, val]) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  });
}

export function renderBloque2(items) {
  const tbody = document.getElementById("itemsBody");
  tbody.innerHTML = items.map((item) => `
    <tr>
      <td class="col_cant">${escapeHtml(item.cantidad)}</td>
      <td class="col_desc">${escapeHtml(item.descripcion)}</td>
      <td class="col_prec">${fmtMoney(item.precioventa)}</td>
      <td class="col_tot">${fmtMoney(item.lineSub)}</td>
    </tr>
  `).join("");
}

export function renderBloque3(footer) {
  Object.entries(footer).forEach(([id, val]) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  });
}

export function renderCalibrationTable(rows) {
  const tbody = document.getElementById("calTableBody");
  tbody.innerHTML = rows.map((r) => `
    <tr>
      <td>${escapeHtml(r.impresora)}</td>
      <td>${escapeHtml(r.bloque)}</td>
      <td>${escapeHtml(r.campo)}</td>
      <td>${Number(r.abs_x_mm || 0).toFixed(2)}</td>
      <td>${Number(r.abs_y_mm || 0).toFixed(2)}</td>
      <td>${Number(r.dx_mm || 0).toFixed(2)}</td>
      <td>${Number(r.dy_mm || 0).toFixed(2)}</td>
      <td>${r.ancho_mm != null ? Number(r.ancho_mm).toFixed(1) : "-"}</td>
      <td>${r.font_size_pt != null ? Number(r.font_size_pt).toFixed(1) : "-"}</td>
    </tr>
  `).join("");
}