export function createProductoSearchIndex(productos = [], fields = []) {
  const entries = [];
  const postingsByGram = new Map();

  productos.forEach((producto, index) => {
    const values = fields.map((field) =>
      String(producto[field] ?? "").toLowerCase()
    );
    entries.push({ producto, values });

    const grams = new Set();
    for (const value of values) {
      for (let size = 1; size <= Math.min(3, value.length); size += 1) {
        for (let start = 0; start <= value.length - size; start += 1) {
          grams.add(value.slice(start, start + size));
        }
      }
    }

    for (const gram of grams) {
      const posting = postingsByGram.get(gram) || [];
      posting.push(index);
      postingsByGram.set(gram, posting);
    }
  });

  return {
    search(query) {
      const normalizedQuery = String(query ?? "").trim().toLowerCase();
      if (!normalizedQuery) return productos.slice();

      const size = Math.min(3, normalizedQuery.length);
      const grams = new Set();
      for (let start = 0; start <= normalizedQuery.length - size; start += 1) {
        grams.add(normalizedQuery.slice(start, start + size));
      }

      let candidates = null;
      for (const gram of grams) {
        const posting = postingsByGram.get(gram);
        if (!posting) return [];
        if (candidates === null) {
          candidates = posting;
        } else {
          const postingSet = new Set(posting);
          candidates = candidates.filter((index) => postingSet.has(index));
          if (!candidates.length) return [];
        }
      }

      return (candidates || [])
        .filter((index) =>
          entries[index].values.some((value) => value.includes(normalizedQuery))
        )
        .map((index) => entries[index].producto);
    },
  };
}

export function findProductoByQuery(productos = [], query) {
  const normalizedQuery = String(query || "").trim().toLowerCase();
  if (!normalizedQuery) return null;

  let prefixMatch = null;
  let partialMatch = null;

  for (const producto of productos) {
    const fields = [producto.nombreproducto, producto.codigo].map((value) =>
      String(value || "").toLowerCase()
    );

    if (fields.includes(normalizedQuery)) return producto;
    if (!prefixMatch && fields.some((value) => value.startsWith(normalizedQuery))) {
      prefixMatch = producto;
    }
    if (!partialMatch && fields.some((value) => value.includes(normalizedQuery))) {
      partialMatch = producto;
    }
  }

  return prefixMatch || partialMatch;
}
