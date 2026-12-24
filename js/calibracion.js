export function applyCalibrationToDOM(rows) {
  if (!Array.isArray(rows) || !rows.length) return;

  const sheet = document.getElementById("sheet");
  const first = rows[0];
  if (sheet && first) {
    if (first.sheet_width_mm) sheet.style.width = `${Number(first.sheet_width_mm)}mm`;
    if (first.sheet_height_mm) sheet.style.height = `${Number(first.sheet_height_mm)}mm`;
    if (first.calco_opacity != null) sheet.style.setProperty("--calco-opacity", String(first.calco_opacity));
    if (first.calco_fit) sheet.style.setProperty("--calco-fit", String(first.calco_fit));
    if (first.calco_scale != null) sheet.style.setProperty("--calco-scale", String(first.calco_scale));
    if (first.calco_x_mm != null) sheet.style.setProperty("--calco-x", `${Number(first.calco_x_mm)}mm`);
    if (first.calco_y_mm != null) sheet.style.setProperty("--calco-y", `${Number(first.calco_y_mm)}mm`);
  }

  for (const r of rows) {
    const targets = r.selector_css ? [...document.querySelectorAll(r.selector_css)] : [];
    if (!targets.length) continue;

    const dx = Number(r.dx_mm) || 0;
    const dy = Number(r.dy_mm) || 0;
    const isHidden = r.visible === false || r.visible === "false" || r.visible === 0;

    for (const el of targets) {
      if (isHidden) {
        el.style.display = "none";
        continue;
      }
      el.style.removeProperty("display");

      if (r.campo === "itemsBody") {
        const block = el.closest(".bloque-items");
        if (block && r.abs_y_mm != null) block.style.top = `${Number(r.abs_y_mm) + dy}mm`;
        if (r.alto_fila_mm != null) el.style.setProperty("--row-h", `${Number(r.alto_fila_mm)}mm`);
      } else {
        el.style.setProperty("--dx", `${dx}mm`);
        el.style.setProperty("--dy", `${dy}mm`);
        if (r.abs_x_mm != null && r.bloque !== "bloque_2_items") {
          el.style.setProperty("--abs-x", `${Number(r.abs_x_mm)}mm`);
        }
        if (r.abs_y_mm != null && r.bloque !== "bloque_2_items") {
          el.style.setProperty("--abs-y", `${Number(r.abs_y_mm)}mm`);
        }
      }

      if (r.ancho_mm != null && Number(r.ancho_mm) > 0) el.style.width = `${Number(r.ancho_mm)}mm`;
      if (r.alto_min_mm != null && Number(r.alto_min_mm) > 0) el.style.minHeight = `${Number(r.alto_min_mm)}mm`;
      if (r.padding_right_mm != null) el.style.paddingRight = `${Number(r.padding_right_mm)}mm`;
      if (r.font_family) el.style.fontFamily = r.font_family;
      if (r.font_size_pt != null && Number(r.font_size_pt) > 0) el.style.fontSize = `${Number(r.font_size_pt)}pt`;
      if (r.font_weight) el.style.fontWeight = String(r.font_weight);
      if (r.line_height != null) el.style.lineHeight = String(r.line_height);
      if (r.text_align) el.style.textAlign = r.text_align;
      if (r.white_space) el.style.whiteSpace = r.white_space;
      if (r.color_hex) el.style.color = r.color_hex;
      if (r.tabular_nums) el.style.fontVariantNumeric = "tabular-nums";
    }
  }
}