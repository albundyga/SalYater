import { esc, fmtMoney, fmtDate } from "./format.js";

export function addDaysISO(dateInput, days) {
  if (!dateInput) return null;
  const base = new Date(dateInput);
  if (Number.isNaN(base.getTime())) return null;
  const d = new Date(base.getTime());
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function buildHeaderHTML(h) {
  return `
    <div class="header">
      <div class="brand">
        <img
          class="brand-banner"
          src="./Encabezado%20Plano.png"
          alt="INVERSIONES SAL-YATER, C.A. - J-41043158-0"
          onerror="this.style.display='none';this.nextElementSibling.style.display='block';"
        />
        <div class="brand-fallback">
          <h1>INVERSIONES SAL-YATER, C.A.</h1>
          <div class="rif">J-41043158-0</div>
          <div class="slogan">La Solución a Sus Necesidades</div>
        </div>
      </div>
      <div class="doc-box">
        <div class="title">COTIZACIÓN N° ${esc(h.idcotizacion)}</div>
        <div class="date"><strong>Fecha:</strong> ${esc(fmtDate(h.fecha) || "N/D")}</div>
      </div>
    </div>
  `;
}

export function buildClientHTML(h) {
  return `
    <table class="client-grid">
      <tr><td class="lbl">Señores:</td><td colspan="3"><strong>${esc(h.cliente_nombre || "")}</strong></td></tr>
      <tr><td class="lbl">Dirección:</td><td colspan="3">${esc(h.cliente_direccion || "")}</td></tr>
      <tr><td class="lbl">Ciudad:</td><td style="width:36%">${esc(h.cliente_ciudad || "")}</td><td class="lbl">RIF:</td><td style="width:36%">${esc(h.cliente_rif || "")}</td></tr>
      <tr><td class="lbl">Teléfono:</td><td>${esc(h.cliente_telefono || "")}</td><td class="lbl">Atención:</td><td></td></tr>
    </table>
  `;
}

export function buildItemsTableHTML(rowsHtml) {
  return `
    <table class="items">
      <thead>
        <tr>
          <th style="width:45%">Descripción</th>
          <th style="width:15%">Marca</th>
          <th style="width:7%">Cant</th>
          <th style="width:7%">Dcto</th>
          <th style="width:13%">Precio Unidad</th>
          <th style="width:13%">Monto</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  `;
}

export function buildClosingHTML(h, subtotal, ivaTotal) {
  const validUntilISO = addDaysISO(h.fecha, 8);
  const validUntil = validUntilISO ? (fmtDate(validUntilISO) || "") : "";

  return `
    <div class="closing-block">
      <div class="mid-row">
        <div class="cond-box">
          <table>
            <colgroup><col style="width:45%"><col></colgroup>
            <tr><td class="lbl">Forma de Pago:</td><td>${esc(h.condiciones || "")}</td></tr>
            <tr><td class="lbl">Tiempo de Entrega:</td><td>${esc(h.tiempoentrega || "")}</td></tr>
            <tr><td class="lbl">Válido hasta:</td><td>${esc(validUntil)}</td></tr>
            <tr><td class="lbl">Elaborado por:</td><td>${esc(h.empleado_nombre || "")}</td></tr>
          </table>
        </div>
        <div class="qr-side">
          <img
            class="qr-img"
            src="./QR.png"
            alt="Código QR"
            onerror="this.style.display='none';this.nextElementSibling.style.display='block';"
          />
          <div class="qr-fallback">QR.png</div>
        </div>
        <div class="totals-box">
          <table>
            <tr><td><strong>Subtotal</strong></td><td class="num">${fmtMoney(subtotal)}</td></tr>
            <tr><td><strong>I.V.A.</strong></td><td class="num">${fmtMoney(ivaTotal)}</td></tr>
            <tr class="grand"><td>TOTAL</td><td class="num">${fmtMoney(subtotal + ivaTotal)}</td></tr>
          </table>
        </div>
      </div>

      <div class="obs-bar"><strong>Observaciones:</strong> ${esc(h.observaciones || "")}</div>

      <div class="banks"><strong>DEPÓSITOS / TRANSFERENCIA EN CUENTA CORRIENTE:</strong><br/>Provincial: 0108-0096-07-0100157008  |  Venezuela: 0102-0117-95-0000483012</div>
    </div>
  `;
}

export function buildTermsHTML() {
  return `
    <div class="terms">
      <strong>Condiciones:</strong>
      <ol>
        <li>Los precios indicados en esta oferta son válidos hasta la fecha de vencimiento del presente documento.</li>
        <li>Las Órdenes de Compra (ODC) recibidas serán consideradas firmes al momento de cumplir con la Forma de pago mencionada en la cotización.</li>
        <li>Las ODC deben hacer mención expresa del número y fecha de la cotización, dirección exacta de entrega y forma de despacho o envío.</li>
        <li>Si los pagos por concepto de abonos son recibidos extemporáneamente y existen variaciones en precios, el comprador se compromete a pagar las diferencias antes del procesamiento; caso contrario se reembolsará descontando un 1% por gastos administrativos.</li>
        <li>BAJO NINGÚN CONCEPTO SE EMITIRÁN FACTURAS COMERCIALES PARA LA TRAMITACIÓN DE ADELANTOS O PAGOS ANTICIPADOS. Dicho documento será emitido únicamente al recibir el abono o adelanto correspondiente.</li>
        <li>Los tiempos de entrega son estimados al momento de emitir la cotización y pueden variar dependiendo de la existencia en almacenes o fabricantes.</li>
        <li>Productos cotizados "Contra Entrega" ameritan el intercambio del bien o servicio por el instrumento de pago al momento de la entrega; en caso contrario se aplicará 1,5% por gastos de financiamiento y 0,5% adicional por cada día hábil transcurrido.</li>
        <li>Con la emisión de la Orden de compra y el pago, el comprador acepta los términos de la presente cotización.</li>
      </ol>
    </div>
  `;
}

export function buildBottomFixedHTML(pageNum, totalPages, isLast = false) {
  return `
    <div class="bottom-fixed">
      <div class="page-counter">Página ${pageNum} de ${totalPages}</div>
      ${isLast ? buildTermsHTML() : ""}
      <div class="footer-bar">Av. Las Delicias #29, Maracay Edo. Aragua.  |  (0243)-241.78.24  |  Inv.salyater@gmail.com</div>
    </div>
  `;
}