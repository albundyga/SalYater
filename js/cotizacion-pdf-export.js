import { waitImages } from "./cotizacion-pdf-pagination.js";

let pdfObjectUrl = null;

export function setPdfStatus(msg, isError = false) {
  const el = document.getElementById("pdfStatus");
  if (!el) return;
  el.style.display = "block";
  el.classList.toggle("is-error", isError);
  el.textContent = msg;
}

export function installGlobalErrorHandlers() {
  window.addEventListener("error", (ev) => {
    setPdfStatus(
      `Error JS: ${ev.message || "desconocido"} (${ev.filename || ""}:${ev.lineno || ""})`,
      true
    );
  });

  window.addEventListener("unhandledrejection", (ev) => {
    const reason = ev?.reason?.message || String(ev?.reason || "promesa rechazada");
    setPdfStatus(`Promesa rechazada: ${reason}`, true);
  });
}

export function esCapacitorWebView() {
  if (
    window.Capacitor &&
    (typeof window.Capacitor.isNativePlatform === "function"
      ? window.Capacitor.isNativePlatform()
      : window.Capacitor.getPlatform?.() !== "web")
  ) {
    return true;
  }

  const userAgent = navigator.userAgent || "";
  return /\bAndroid\b/i.test(userAgent) &&
    (/\bwv\b/i.test(userAgent) || /\bVersion\/4\.0\b/i.test(userAgent));
}

export function mostrarAccionesPdf(blob, fileName) {
  const actions = document.getElementById("pdfActions");
  const file = new File([blob], `${fileName}.pdf`, { type: "application/pdf" });
  if (pdfObjectUrl) URL.revokeObjectURL(pdfObjectUrl);
  pdfObjectUrl = URL.createObjectURL(blob);
  actions.replaceChildren();

  let canShareFile = typeof navigator.share === "function";
  if (canShareFile && typeof navigator.canShare === "function") {
    try {
      canShareFile = navigator.canShare({ files: [file] });
    } catch {
      canShareFile = false;
    }
  }

  if (canShareFile) {
    const shareButton = document.createElement("button");
    shareButton.type = "button";
    shareButton.textContent = "Compartir PDF";
    shareButton.addEventListener("click", async () => {
      try {
        await navigator.share({ files: [file], title: fileName });
        setPdfStatus("PDF compartido.");
      } catch (err) {
        if (err?.name === "AbortError") {
          setPdfStatus("Compartir cancelado. Puedes descargar el PDF.");
          return;
        }
        console.error("Error compartiendo PDF:", err);
        setPdfStatus(`No se pudo compartir el PDF: ${err?.message || String(err)}`, true);
      }
    });
    actions.appendChild(shareButton);
  }

  const downloadLink = document.createElement("a");
  downloadLink.href = pdfObjectUrl;
  downloadLink.download = `${fileName}.pdf`;
  downloadLink.textContent = "Descargar PDF";
  downloadLink.addEventListener("click", () => {
    setPdfStatus("Si la descarga no comienza, usa Compartir PDF o abre esta página en Chrome.");
  });
  actions.appendChild(downloadLink);
  actions.hidden = false;
  return { file, canShareFile };
}

export async function generarPdfCliente(appEl, fileName) {
  if (typeof window.html2pdf !== "function") {
    throw new Error("No se cargó la librería html2pdf.js");
  }

  setPdfStatus("Paso 1/3: preparando imágenes y estilos...");
  document.body.classList.add("exporting");
  await waitImages(appEl);

  const opt = {
    margin: 0,
    filename: `${fileName}.pdf`,
    image: { type: "jpeg", quality: 0.95 },
    html2canvas: {
      scale: 1.5,
      useCORS: true,
      logging: false,
      backgroundColor: "#ffffff"
    },
    jsPDF: {
      unit: "mm",
      format: "letter",
      orientation: "portrait"
    },
    pagebreak: { mode: ["css", "legacy"] }
  };

  try {
    setPdfStatus("Paso 2/3: renderizando PDF con html2canvas...");
    const blob = await Promise.race([
      window.html2pdf().set(opt).from(appEl).outputPdf("blob"),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Tiempo agotado (15s) al renderizar el PDF")), 15000)
      )
    ]);

    setPdfStatus(`Paso 3/3: PDF generado (${Math.round(blob.size / 1024)} KB).`);
    const { file, canShareFile } = mostrarAccionesPdf(blob, fileName);

    if (canShareFile) {
      try {
        await navigator.share({ files: [file], title: fileName });
        setPdfStatus("PDF compartido.");
        return;
      } catch (err) {
        if (err?.name === "AbortError") {
          setPdfStatus("Compartir cancelado. Puedes elegir Compartir PDF o Descargar PDF.");
          return;
        }
        console.error("Error compartiendo PDF:", err);
        setPdfStatus("No se pudo abrir el selector. Elige Compartir PDF o Descargar PDF.");
      }
    } else {
      setPdfStatus("PDF listo. Elige Descargar PDF.");
    }
  } finally {
    document.body.classList.remove("exporting");
  }
}

export function setupPdfButton(appEl) {
  const btn = document.getElementById("btnPrintPdf");
  if (!btn) return;

  btn.addEventListener("click", async () => {
    if (!esCapacitorWebView()) {
      window.print();
      return;
    }

    const textoOriginal = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Generando PDF...";
    setPdfStatus("Iniciando generación de PDF en WebView...");
    try {
      await generarPdfCliente(appEl, document.title || "Cotizacion");
    } catch (err) {
      const detalle = err?.message || String(err);
      console.error("Error generando PDF:", err);
      setPdfStatus(`Error generando PDF: ${detalle}`, true);
      try { alert(`No se pudo generar el PDF en la app: ${detalle}`); } catch (_) {}
    } finally {
      btn.disabled = false;
      btn.textContent = textoOriginal;
    }
  });
}