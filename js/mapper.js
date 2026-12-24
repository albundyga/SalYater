export const MAX_ITEMS = 25;

export function fmtDate(val) {
  if (!val) return "";
  const s = String(val).slice(0, 10);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
}

export function fmtMoney(n) {
  return Number(n || 0).toLocaleString("es-VE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

export function mapPedidoRows(rows) {
  if (!rows || !rows.length) return null;
  const h = rows[0];

  const rawTasa = Number(h.tasacambio);
  const tasa = Number.isFinite(rawTasa) && rawTasa > 0 ? rawTasa : 1;

  const itemsAll = rows.map((r) => {
    const cantidad = Number(r.cantidad || 0);
    const precioventaDiv = Number(r.precioventa || 0);
    const descuentoDiv = Number(r.descuento || 0);
    const fraccioniva = Number(r.fraccioniva ?? 0.16);

    const precioventa = precioventaDiv * tasa;
    const descuento = descuentoDiv * tasa;

    const lineSub = Math.max(0, cantidad * precioventa - descuento);
    const lineIva = lineSub * fraccioniva;

    return {
      cantidad,
      descripcion: r.nombreproducto || "",
      precioventa,
      lineSub,
      lineIva
    };
  });

  const items = itemsAll.slice(0, MAX_ITEMS);
  const overflowCount = Math.max(0, itemsAll.length - MAX_ITEMS);

  const subtotal = items.reduce((acc, i) => acc + i.lineSub, 0);
  const iva = items.reduce((acc, i) => acc + i.lineIva, 0);
  const total = subtotal + iva;
  const alicuotaPct = h.fraccioniva != null ? Math.round(Number(h.fraccioniva) * 100) : 16;

  return {
    idpedido: Number(h.idpedido),
    totalRows: rows.length,
    overflowCount,
    header: {
      cliente_nombre: h.cliente_nombre || "",
      cliente_direccion: h.cliente_direccion || "",
      cliente_telefono: h.cliente_telefono || "",
      cliente_rif: h.cliente_rif || "",
      idpedido: String(h.idpedido ?? ""),
      fecha: fmtDate(h.fecha),
      empleado_nombre: h.empleado_nombre || "",
      factura: h.factura != null ? `FACTURA # ${String(h.factura).padStart(6, "0")}` : "COTIZACIÓN",
      tasacambio: h.tasacambio != null ? `Tasa: ${Number(h.tasacambio).toFixed(4)}` : ""
    },
    items,
    footer: {
      observaciones: h.observaciones || "",
      subtotal_doc: fmtMoney(subtotal),
      alicuota: `${alicuotaPct}%`,
      iva_doc: fmtMoney(iva),
      total_doc: fmtMoney(total)
    }
  };
}