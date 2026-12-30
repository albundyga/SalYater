const appliedStyles = new Map();

function setCalibrationStyle(element, property, value) {
  let properties = appliedStyles.get(element);
  if (!properties) {
    properties = new Set();
    appliedStyles.set(element, properties);
  }
  properties.add(property);
  element.style.setProperty(property, String(value));
}

function clearCalibrationStyles() {
  for (const [element, properties] of appliedStyles) {
    for (const property of properties) {
      element.style.removeProperty(property);
    }
  }
  appliedStyles.clear();
}

export function applyCalibrationToDOM(rows) {
  clearCalibrationStyles();
  if (!Array.isArray(rows) || !rows.length) return;

  const sheet = document.getElementById("sheet");
  const first = rows[0];
  if (sheet && first) {
    if (first.sheet_width_mm) {
      setCalibrationStyle(sheet, "width", `${Number(first.sheet_width_mm)}mm`);
    }
    if (first.sheet_height_mm) {
      setCalibrationStyle(sheet, "height", `${Number(first.sheet_height_mm)}mm`);
    }
    if (first.calco_opacity != null) {
      setCalibrationStyle(sheet, "--calco-opacity", first.calco_opacity);
    }
    if (first.calco_fit) {
      setCalibrationStyle(sheet, "--calco-fit", first.calco_fit);
    }
    if (first.calco_scale != null) {
      setCalibrationStyle(sheet, "--calco-scale", first.calco_scale);
    }
    if (first.calco_x_mm != null) {
      setCalibrationStyle(sheet, "--calco-x", `${Number(first.calco_x_mm)}mm`);
    }
    if (first.calco_y_mm != null) {
      setCalibrationStyle(sheet, "--calco-y", `${Number(first.calco_y_mm)}mm`);
    }
  }

  for (const row of rows) {
    const targets = row.selector_css
      ? [...document.querySelectorAll(row.selector_css)]
      : [];
    const dx = Number(row.dx_mm) || 0;
    const dy = Number(row.dy_mm) || 0;
    const isHidden =
      row.visible === false || row.visible === "false" || row.visible === 0;

    for (const element of targets) {
      if (isHidden) {
        setCalibrationStyle(element, "display", "none");
        continue;
      }
      element.style.removeProperty("display");

      if (row.campo === "itemsBody") {
        const block = element.closest(".bloque-items");
        if (block && row.abs_y_mm != null) {
          setCalibrationStyle(block, "top", `${Number(row.abs_y_mm) + dy}mm`);
        }
        if (row.alto_fila_mm != null) {
          setCalibrationStyle(element, "--row-h", `${Number(row.alto_fila_mm)}mm`);
        }
      } else {
        setCalibrationStyle(element, "--dx", `${dx}mm`);
        setCalibrationStyle(element, "--dy", `${dy}mm`);
        if (row.abs_x_mm != null && row.bloque !== "bloque_2_items") {
          setCalibrationStyle(element, "--abs-x", `${Number(row.abs_x_mm)}mm`);
        }
        if (row.abs_y_mm != null && row.bloque !== "bloque_2_items") {
          setCalibrationStyle(element, "--abs-y", `${Number(row.abs_y_mm)}mm`);
        }
      }

      if (row.ancho_mm != null && Number(row.ancho_mm) > 0) {
        setCalibrationStyle(element, "width", `${Number(row.ancho_mm)}mm`);
      }
      if (row.alto_min_mm != null && Number(row.alto_min_mm) > 0) {
        setCalibrationStyle(element, "min-height", `${Number(row.alto_min_mm)}mm`);
      }
      if (row.padding_right_mm != null) {
        setCalibrationStyle(element, "padding-right", `${Number(row.padding_right_mm)}mm`);
      }
      if (row.font_family) {
        setCalibrationStyle(element, "font-family", row.font_family);
      }
      if (row.font_size_pt != null && Number(row.font_size_pt) > 0) {
        setCalibrationStyle(element, "font-size", `${Number(row.font_size_pt)}pt`);
      }
      if (row.font_weight) {
        setCalibrationStyle(element, "font-weight", row.font_weight);
      }
      if (row.line_height != null) {
        setCalibrationStyle(element, "line-height", row.line_height);
      }
      if (row.text_align) {
        setCalibrationStyle(element, "text-align", row.text_align);
      }
      if (row.white_space) {
        setCalibrationStyle(element, "white-space", row.white_space);
      }
      if (row.color_hex) {
        setCalibrationStyle(element, "color", row.color_hex);
      }
      if (row.tabular_nums) {
        setCalibrationStyle(element, "font-variant-numeric", "tabular-nums");
      }
    }
  }
}
