// ./js/cotizaciones-picker.js
import { esc, formatCotLabel } from "./format.js";

export function populateCotDatalist(cotizaciones, listId = "cotOptionsList") {
  const listEl = document.getElementById(listId);
  if (!listEl) return;

  listEl.innerHTML = cotizaciones
    .map(c => `<option value="${esc(formatCotLabel(c))}" data-id="${esc(c.idcotizacion)}"></option>`)
    .join("");
}

export function resolveCotizacionId(query, cotizaciones) {
  const q = String(query || "").trim();
  if (!q) return null;

  const numMatch = q.match(/^#?(\d+)/);
  if (numMatch) {
    const id = Number(numMatch[1]);
    if (cotizaciones.some(c => Number(c.idcotizacion) === id)) return id;
  }

  const qLower = q.toLowerCase();
  const found = cotizaciones.find(c => formatCotLabel(c).toLowerCase().includes(qLower));
  return found ? Number(found.idcotizacion) : null;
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

  const handleGo = () => {
    const id = resolveCotizacionId(input.value, list);
    if (id != null) onSelectCotizacion(id);
  };

  input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    handleGo();
    input.blur();
  });

  input.addEventListener("change", handleGo);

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