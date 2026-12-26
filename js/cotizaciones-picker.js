// ./js/cotizaciones-picker.js
import { esc, formatCotLabel } from "./format.js";

export function populateCotDatalist(cotizaciones, listId = "cotOptionsList") {
  const listEl = document.getElementById(listId);
  if (!listEl) return;

  listEl.innerHTML = cotizaciones
    .map(c => `<option value="${esc(formatCotLabel(c))}" data-id="${esc(c.idcotizacion)}"></option>`)
    .join("");
}

export function extractCotizacionNumber(query) {
  const m = String(query || "").trim().match(/^(\d+)/);
  if (!m) return null;
  const id = Number(m[1]);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function initCotPicker({
  cotizaciones = [],
  onSelectCotizacion,
  inputId = "selCotizacion",
  listId = "cotOptionsList"
}) {
  const input = document.getElementById(inputId);
  if (!input) return null;

  let list = cotizaciones;
  populateCotDatalist(list, listId);

  input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const id = extractCotizacionNumber(input.value);
    if (id != null) {
      onSelectCotizacion(id);
      input.blur();
    }
  });

  return {
    setItems(nextCotizaciones) {
      list = nextCotizaciones || [];
      populateCotDatalist(list, listId);
    },
    sync(cotizacionActual) {
      if (!cotizacionActual) return;
      input.value = formatCotLabel(cotizacionActual);
    }
  };
}