import test from "node:test";
import assert from "node:assert/strict";
import { createCalibrationLoader } from "../js/calibration-loader.js";
import { applyCalibrationToDOM } from "../js/calibracion.js";

class MockStyle {
  values = new Map();

  setProperty(name, value) {
    this.values.set(name, String(value));
  }

  removeProperty(name) {
    this.values.delete(name);
  }

  getPropertyValue(name) {
    return this.values.get(name) || "";
  }
}

test("failed calibration load returns no rows and an explicit error", async () => {
  const failure = new Error("offline");
  const load = createCalibrationLoader(async () => {
    throw failure;
  });

  assert.deepEqual(await load("Printer B"), {
    stale: false,
    rows: [],
    error: failure,
  });
});

test("a late calibration response cannot replace a newer printer selection", async () => {
  let resolveFirst;
  const load = createCalibrationLoader(
    (printer) =>
      printer === "Printer A"
        ? new Promise((resolve) => {
            resolveFirst = resolve;
          })
        : Promise.resolve([{ campo: "cliente_nombre" }])
  );

  const oldRequest = load("Printer A");
  const currentRequest = await load("Printer B");
  resolveFirst([{ campo: "stale" }]);

  assert.deepEqual(currentRequest, {
    stale: false,
    rows: [{ campo: "cliente_nombre" }],
    error: null,
  });
  assert.deepEqual(await oldRequest, { stale: true, rows: [], error: null });
});

test("clearing calibration removes styles from the previously selected printer", (t) => {
  const sheet = { style: new MockStyle() };
  const field = {
    style: new MockStyle(),
    closest: () => null,
  };
  const originalDocument = globalThis.document;
  globalThis.document = {
    getElementById: (id) => (id === "sheet" ? sheet : null),
    querySelectorAll: (selector) => (selector === "#field" ? [field] : []),
  };
  t.after(() => {
    globalThis.document = originalDocument;
  });

  applyCalibrationToDOM([
    {
      sheet_width_mm: 216,
      calco_opacity: 0.2,
      selector_css: "#field",
      visible: false,
      font_size_pt: 10,
      dx_mm: 2,
    },
  ]);
  assert.equal(sheet.style.getPropertyValue("width"), "216mm");
  assert.equal(field.style.getPropertyValue("display"), "none");

  applyCalibrationToDOM([]);
  assert.equal(sheet.style.getPropertyValue("width"), "");
  assert.equal(sheet.style.getPropertyValue("--calco-opacity"), "");
  assert.equal(field.style.getPropertyValue("display"), "");
  assert.equal(field.style.getPropertyValue("font-size"), "");
  assert.equal(field.style.getPropertyValue("--dx"), "");
});
