export function createCalibrationLoader(fetchRows) {
  let requestId = 0;

  return async (printer) => {
    const currentRequest = ++requestId;
    try {
      const rows = await fetchRows(printer);
      if (currentRequest !== requestId) {
        return { stale: true, rows: [], error: null };
      }
      if (!Array.isArray(rows)) {
        throw new TypeError("La calibración debe devolverse como una lista.");
      }
      return { stale: false, rows, error: null };
    } catch (error) {
      if (currentRequest !== requestId) {
        return { stale: true, rows: [], error: null };
      }
      return { stale: false, rows: [], error };
    }
  };
}
