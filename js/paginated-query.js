import { sb } from "./sb.js";

export async function fetchAllPages(path, { pageSize = 1000, onProgress } = {}) {
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    throw new RangeError("El tamaño de página debe ser un entero positivo.");
  }

  const separator = path.includes("?") ? "&" : "?";
  const rows = [];

  for (let offset = 0; ; offset += pageSize) {
    const page = await sb(
      `${path}${separator}limit=${pageSize}&offset=${offset}`
    );
    if (!Array.isArray(page)) {
      throw new TypeError("La consulta paginada debe devolver una lista.");
    }
    if (page.length === 0) break;

    rows.push(...page);
    onProgress?.(rows.length);
    if (page.length < pageSize) break;
  }

  return rows;
}
