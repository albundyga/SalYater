import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
import { esc, fmtMoney } from "./format.js";
import { paginateItems } from "./cotizacion-pdf-pagination.js";
import { installGlobalErrorHandlers, setupPdfButton } from "./cotizacion-pdf-export.js";

installGlobalErrorHandlers();

async function run() {
  if (typeof window.renderHomeButton === "function") {
    window.renderHomeButton("#homeSlot");
  }

  const qs = new URLSearchParams(location.search);
  const id = qs.get("idcotizacion");
  const tasa = Number(qs.get("tasa") || 1) > 0 ? Number(qs.get("tasa") || 1) : 1;
  const appEl = document.getElementById("app");
  setupPdfButton(appEl);

  if (!id) {
    appEl.innerHTML = `<div class="err">Falta el parámetro <b>idcotizacion</b>.</div>`;
    return;
  }

  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/vista_cotizacion_impresion?idcotizacion=eq.${encodeURIComponent(id)}&select=*&order=codigo.asc`,
    {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`
      }
    }
  );

  if (!res.ok) {
    appEl.innerHTML = `<div class="err">Error HTTP ${res.status} al consultar Supabase.</div>`;
    return;
  }

  const rows = await res.json();
  if (!rows?.length) {
    appEl.innerHTML = `<div class="err">No se encontró la cotización #${esc(id)}.</div>`;
    return;
  }

  const h = rows[0];
  let subtotal = 0;
  let ivaTotal = 0;

  const itemEntries = rows.map(r => {
    const cant = Number(r.cantidad || 0);
    const dcto = Number(r.descuento || 0);
    const precio = Number(r.precioventa || 0) * tasa;
    const fracIva = Number(r.fraccioniva ?? 0.16);
    const monto = cant * precio * (1 - dcto / 100);

    subtotal += monto;
    ivaTotal += monto * fracIva;

    const cellsHtml = `<td>${esc(r.nombreproducto || r.codigo)}</td><td class="ctr">${esc(r.marca || "")}</td><td class="ctr">${cant}</td><td class="ctr">${dcto}%</td><td class="num">${fmtMoney(precio)}</td><td class="num">${fmtMoney(monto)}</td>`;
    return { cellsHtml, html: `<tr>${cellsHtml}</tr>` };
  });

  document.title = `Cotizacion_${h.idcotizacion}`;
  await paginateItems(h, itemEntries, subtotal, ivaTotal, appEl);
}

run();