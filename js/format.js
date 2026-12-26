// ./js/format.js
export function esc(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function fmtMoney(n) {
  return Number(n || 0).toLocaleString("es-VE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

export function fmtDate(iso) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || "");
}

export function formatCotLabel(c) {
  const num = String(c?.idcotizacion ?? "").trim();
  const rawCode = String(
    c?.codigo_cliente ?? c?.cliente_codigo ?? c?.idcliente ?? c?.rif ?? ""
  ).trim();
  const code = rawCode.replace(/[^A-Za-z0-9]/g, "").slice(0, 5).toUpperCase();
  return code ? `${num} — ${code}` : num;
}