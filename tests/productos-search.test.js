import test from "node:test";
import assert from "node:assert/strict";
import {
  createProductoSearchIndex,
  findProductoByQuery,
} from "../js/productos-search.js";

const fields = ["codigo", "nombreproducto", "marca", "categoria"];
const products = [
  { codigo: "P-1", nombreproducto: "Cable rojo", marca: "Norte", categoria: "Eléctrico" },
  { codigo: "P-2", nombreproducto: "Cable azul", marca: null, categoria: "Eléctrico" },
  { codigo: "LAMP-1", nombreproducto: "Lámpara", marca: "Sur", categoria: "Iluminación" },
];

test("índice conserva los resultados y el orden de la búsqueda por subcadena", () => {
  const index = createProductoSearchIndex(products, fields);
  const queries = ["", "p-", "cable", "able a", "NORTE", "lám", "zz"];

  for (const query of queries) {
    const normalized = query.trim().toLowerCase();
    const expected = products.filter((product) =>
      fields.some((field) =>
        String(product[field] ?? "").toLowerCase().includes(normalized)
      )
    );
    assert.deepEqual(index.search(query), expected, `query "${query}"`);
  }
});

test("selección prioriza coincidencia exacta y luego prefijo", () => {
  assert.equal(
    findProductoByQuery(products, "cable rojo"),
    products[0]
  );
  assert.equal(
    findProductoByQuery(
      [
        { codigo: "P-1", nombreproducto: "A-1 accesorio" },
        { codigo: "A-1", nombreproducto: "Otra cosa" },
      ],
      "a-1"
    ).codigo,
    "A-1"
  );
});
