import { fmtDate, fmtMoney } from "./format.js";
import { calcularTotalesDocumento } from "./calc-documento.js";
import { MAX_PRINT_ITEMS } from "./limits.js";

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

    return {
      cantidad,
      descripcion: r.nombreproducto || "",
      precioventa,
      descuento,
      fraccioniva,
    };
  });

  const visibleItems = itemsAll.slice(0, MAX_PRINT_ITEMS);
  const totals = calcularTotalesDocumento(visibleItems, "precioventa");
  const items = visibleItems.map((item, index) => ({
    cantidad: item.cantidad,
    descripcion: item.descripcion,
    precioventa: item.precioventa,
    lineSub: totals.lineas[index].subtotal,
    lineIva: totals.lineas[index].iva,
  }));
  const overflowCount = Math.max(0, itemsAll.length - MAX_PRINT_ITEMS);

  const { subtotal, iva, total } = totals;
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