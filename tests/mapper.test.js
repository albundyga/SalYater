import test from "node:test";
import assert from "node:assert/strict";
import { mapPedidoRows } from "../js/mapper.js";
import { MAX_PRINT_ITEMS } from "../js/limits.js";

test("forma libre imprime hasta su capacidad física y reporta el exceso", () => {
  const rows = Array.from({ length: MAX_PRINT_ITEMS + 3 }, (_, index) => ({
    idpedido: 42,
    fecha: "2026-12-30",
    tasacambio: 1,
    cantidad: 1,
    precioventa: index + 1,
    descuento: 0,
    fraccioniva: 0,
    nombreproducto: `Producto ${index + 1}`,
  }));

  const model = mapPedidoRows(rows);

  assert.equal(model.items.length, MAX_PRINT_ITEMS);
  assert.equal(model.overflowCount, 3);
  assert.equal(model.totalRows, MAX_PRINT_ITEMS + 3);
  assert.equal(model.items.at(-1).precioventa, MAX_PRINT_ITEMS);
  assert.equal(model.footer.subtotal_doc, "120,00");
});

test("devuelve null cuando la vista no tiene líneas", () => {
  assert.equal(mapPedidoRows([]), null);
});
