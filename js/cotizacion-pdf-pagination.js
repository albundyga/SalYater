import {
  buildHeaderHTML,
  buildClientHTML,
  buildItemsTableHTML,
  buildClosingHTML,
  buildBottomFixedHTML
} from "./cotizacion-pdf-templates.js";

export async function waitImages(container) {
  const imgs = [...container.querySelectorAll("img")];
  await Promise.all(
    imgs.map(img =>
      img.complete
        ? Promise.resolve()
        : new Promise(res => {
            img.onload = res;
            img.onerror = res;
          })
    )
  );
}

export async function paginateItems(h, itemEntries, subtotal, ivaTotal, appEl) {
  const sandbox = document.createElement("div");
  sandbox.style.position = "fixed";
  sandbox.style.left = "-9999px";
  sandbox.style.top = "0";
  sandbox.style.width = "215.9mm";
  appEl.appendChild(sandbox);

  const probeEl = document.createElement("div");
  probeEl.className = "page";
  probeEl.innerHTML = `<div class="page-body">${buildHeaderHTML(h)}</div>`;
  sandbox.appendChild(probeEl);
  await waitImages(probeEl);
  sandbox.removeChild(probeEl);

  const pagesData = [];
  let cursor = 0;

  while (cursor < itemEntries.length) {
    const isFirst = pagesData.length === 0;
    const pageEl = document.createElement("div");
    pageEl.className = "page";
    pageEl.innerHTML = `
      <div class="page-body">
        ${buildHeaderHTML(h)}
        ${isFirst ? buildClientHTML(h) : ""}
        ${buildItemsTableHTML("")}
      </div>
      ${buildBottomFixedHTML(1, 1, false)}
    `;
    sandbox.appendChild(pageEl);

    const style = getComputedStyle(pageEl);
    const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    const innerHeight = pageEl.clientHeight - padY;
    const bottomFixed = pageEl.querySelector(".bottom-fixed");
    const safetyGapPx = 24;

    const headerEl = pageEl.querySelector(".header");
    const clientEl = pageEl.querySelector(".client-grid");
    const tableEl = pageEl.querySelector("table.items");
    const theadEl = tableEl.querySelector("thead");
    const tbody = tableEl.querySelector("tbody");

    const fixedTopHeight =
      (headerEl?.offsetHeight || 0) +
      (clientEl?.offsetHeight || 0) +
      (theadEl?.offsetHeight || 0) +
      12;

    const maxRowsHeight = innerHeight - bottomFixed.offsetHeight - safetyGapPx - fixedTopHeight;

    const batch = [];
    while (cursor < itemEntries.length) {
      const tr = document.createElement("tr");
      tr.innerHTML = itemEntries[cursor].cellsHtml;
      tbody.appendChild(tr);

      if (tbody.offsetHeight > maxRowsHeight && batch.length > 0) {
        tbody.removeChild(tr);
        break;
      }
      batch.push(itemEntries[cursor].html);
      cursor++;
    }

    pagesData.push({ isFirst, rowsHtml: batch.join(""), attachClosing: false });
    sandbox.removeChild(pageEl);
  }

  const lastPage = pagesData[pagesData.length - 1];
  const testEl = document.createElement("div");
  testEl.className = "page";
  testEl.style.position = "fixed";
  testEl.style.left = "-9999px";
  testEl.style.top = "0";
  testEl.style.height = "auto";
  testEl.style.minHeight = "279.4mm";
  testEl.style.overflow = "visible";
  testEl.innerHTML = `
    <div class="page-body">
      ${buildHeaderHTML(h)}
      ${lastPage.isFirst ? buildClientHTML(h) : ""}
      ${buildItemsTableHTML(lastPage.rowsHtml)}
      ${buildClosingHTML(h, subtotal, ivaTotal)}
    </div>
    ${buildBottomFixedHTML(1, 1, true)}
  `;
  appEl.appendChild(testEl);
  await waitImages(testEl);

  const bodyRect = testEl.querySelector(".page-body").getBoundingClientRect();
  const bottomRect = testEl.querySelector(".bottom-fixed").getBoundingClientRect();
  const limitPx = (279.4 * 96) / 25.4;

  const fitsClosingWithTerms =
    (pagesData.length === 1 && (bodyRect.height + bottomRect.height) <= limitPx + 36) ||
    (bodyRect.height + bottomRect.height) <= limitPx;
  appEl.removeChild(testEl);

  if (fitsClosingWithTerms) {
    lastPage.attachClosing = true;
  } else {
    pagesData.push({ isFirst: false, rowsHtml: "", attachClosing: true });
  }

  const totalPages = pagesData.length;
  appEl.innerHTML = pagesData
    .map((p, idx) => {
      const isLast = idx === totalPages - 1;
      return `
        <div class="page">
          <div class="page-body">
            ${buildHeaderHTML(h)}
            ${p.isFirst ? buildClientHTML(h) : ""}
            ${p.rowsHtml ? buildItemsTableHTML(p.rowsHtml) : ""}
            ${p.attachClosing ? buildClosingHTML(h, subtotal, ivaTotal) : ""}
          </div>
          ${buildBottomFixedHTML(idx + 1, totalPages, isLast)}
        </div>
      `;
    })
    .join("");
}