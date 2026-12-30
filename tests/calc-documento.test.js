import test from "node:test";
import assert from "node:assert/strict";
import {
  calcularTotalesDocumento,
  validarLineasDocumento,
} from "../js/calc-documento.js";
import { MAX_SMALLINT } from "../js/limits.js";

test("calcula importes, descuento e IVA con el precio indicado", () => {
  const result = calcularTotalesDocumento(
    [{ codigo: "a1", cantidad: 2, precioventa: 10, descuento: 3, fraccioniva: 0.16 }],
    "precioventa"
  );

  assert.deepEqual(
    { subtotal: result.subtotal, iva: result.iva, total: result.total },
    { subtotal: 17, iva: 2.72, total: 19.72 }
  );
});

test("rechaza códigos duplicados normalizados y cantidades sobre smallint", () => {
  const duplicate = validarLineasDocumento([
    { codigo: "ab-1", cantidad: 1, precioventa: 2 },
    { codigo: " AB-1 ", cantidad: 1, precioventa: 2 },
  ]);
  assert.equal(duplicate.ok, false);
  assert.match(duplicate.error, /No se puede repetir/);

  const tooMany = validarLineasDocumento(
    [{ codigo: "A1", cantidad: MAX_SMALLINT + 1, precioventa: 2 }],
    "precioventa",
    { maxCantidad: MAX_SMALLINT }
  );
  assert.equal(tooMany.ok, false);
  assert.match(tooMany.error, /supera el máximo/);
});
