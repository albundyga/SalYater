import test from "node:test";
import assert from "node:assert/strict";
import { fetchAllPages } from "../js/paginated-query.js";

test("lee las páginas en orden y reporta progreso acumulado", async (t) => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    const requestUrl = new URL(url);
    const offset = Number(requestUrl.searchParams.get("offset"));
    calls.push(offset);
    const rows =
      offset === 0
        ? [{ id: 1 }, { id: 2 }]
        : offset === 2
          ? [{ id: 3 }]
          : [];
    return new Response(JSON.stringify(rows), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const progress = [];
  const rows = await fetchAllPages("productos?select=id", {
    pageSize: 2,
    onProgress: (count) => progress.push(count),
  });

  assert.deepEqual(rows, [{ id: 1 }, { id: 2 }, { id: 3 }]);
  assert.deepEqual(calls, [0, 2]);
  assert.deepEqual(progress, [2, 3]);
});

test("rechaza tamaños de página inválidos", async () => {
  await assert.rejects(fetchAllPages("productos", { pageSize: 0 }), RangeError);
});
