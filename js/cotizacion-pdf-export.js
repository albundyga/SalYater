import { waitImages } from "./cotizacion-pdf-pagination.js";

/**
 * Mantiene la última URL de objeto (`blob:`) creada para el PDF actual.
 * Se revoca cada vez que se genera un nuevo archivo para evitar fugas de memoria.
 * @type {string | null}
 */
let pdfObjectUrl = null;

/**
 * Muestra o actualiza el banner de estado/diagnóstico en `#pdfStatus`.
 * @param {string} msg - Mensaje a mostrar al usuario.
 * @param {boolean} [isError=false] - Si es `true`, aplica el estilo de error (`.is-error`).
 */
export function setPdfStatus(msg, isError = false) {
  const el = document.getElementById("pdfStatus");
  if (!el) return;
  el.style.display = "block";
  el.classList.toggle("is-error", isError);
  el.textContent = msg;
}

/**
 * Registra manejadores globales para capturar errores síncronos y promesas
 * rechazadas no controladas, reflejándolos en `#pdfStatus`.
 */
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

/**
 * Detecta si la página se está ejecutando dentro de Capacitor o un WebView de Android.
 * @returns {boolean}
 */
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

/**
 * Convierte un `Blob` a base64 por trozos para evitar desbordes de pila con `apply`.
 * @param {Blob} blob
 * @returns {Promise<string>}
 */
async function blobToBase64(blob) {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Devuelve el puente nativo de Android si está inyectado en el WebView.
 * @returns {{ saveAndSharePdf: (base64Data: string, fileName: string) => void } | null}
 */
function getAndroidPdfBridge() {
  const bridge = window.AndroidPdfBridge;
  if (bridge && typeof bridge.saveAndSharePdf === "function") {
    return bridge;
  }
  return null;
}

/**
 * Intenta abrir o compartir el PDF usando el mejor mecanismo disponible en la app.
 * @param {Blob} blob
 * @param {File} file
 * @param {string} fileName
 * @returns {Promise<boolean>}
 */
async function abrirOSalvarEnApp(blob, file, fileName) {
  const bridge = getAndroidPdfBridge();
  if (bridge) {
    setPdfStatus("Enviando PDF a Android...");
    const base64 = await blobToBase64(blob);
    bridge.saveAndSharePdf(base64, `${fileName}.pdf`);
    setPdfStatus("PDF enviado al selector de Android.");
    return true;
  }

  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ files: [file], title: fileName });
      setPdfStatus("PDF compartido.");
      return true;
    } catch (err) {
      if (err?.name === "AbortError") {
        setPdfStatus("Compartir cancelado. Puedes descargar el PDF.");
        return true;
      }
      console.error("Error compartiendo PDF:", err);
    }
  }

  if (pdfObjectUrl) {
    const opened = window.open(pdfObjectUrl, "_blank", "noopener,noreferrer");
    if (opened) {
      setPdfStatus("PDF abierto en visor.");
      return true;
    }
  }

  setPdfStatus("Este WebView bloqueó la descarga/apertura. Abre esta página en Chrome.", true);
  return false;
}

/**
 * Construye y muestra los controles posteriores a la generación del PDF en `#pdfActions`.
 * @param {Blob} blob
 * @param {string} fileName
 * @returns {{ file: File, canShareFile: boolean, hasNativeBridge: boolean }}
 */
export function mostrarAccionesPdf(blob, fileName) {
  const actions = document.getElementById("pdfActions");
  const file = new File([blob], `${fileName}.pdf`, { type: "application/pdf" });
  const androidBridge = getAndroidPdfBridge();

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

  const actionButton = document.createElement("button");
  actionButton.type = "button";
  actionButton.textContent = androidBridge ? "Descargar / Compartir PDF" : "Abrir / Descargar PDF";
  actionButton.addEventListener("click", async () => {
    try {
      const ok = await abrirOSalvarEnApp(blob, file, fileName);
      if (!ok && !androidBridge) {
        const tempLink = document.createElement("a");
        tempLink.href = pdfObjectUrl;
        tempLink.download = `${fileName}.pdf`;
        tempLink.click();
      }
    } catch (err) {
      console.error("Error procesando PDF:", err);
      setPdfStatus(`No se pudo procesar el PDF: ${err?.message || String(err)}`, true);
    }
  });
  actions.appendChild(actionButton);

  if (!androidBridge) {
    const downloadLink = document.createElement("a");
    downloadLink.href = pdfObjectUrl;
    downloadLink.download = `${fileName}.pdf`;
    downloadLink.textContent = "Descargar PDF";
    downloadLink.addEventListener("click", () => {
      setPdfStatus("Si la descarga no comienza, usa Compartir PDF o abre esta página en Chrome.");
    });
    actions.appendChild(downloadLink);
  }

  actions.hidden = false;
  return { file, canShareFile, hasNativeBridge: Boolean(androidBridge) };
}

/**
 * Renderiza `#app` a un `Blob` PDF en el cliente usando `html2pdf.js`.
 * @param {HTMLElement} appEl
 * @param {string} fileName
 * @returns {Promise<void>}
 */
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
    const { file, canShareFile, hasNativeBridge } = mostrarAccionesPdf(blob, fileName);

    if (hasNativeBridge) {
      try {
        await abrirOSalvarEnApp(blob, file, fileName);
        return;
      } catch (err) {
        console.error("Error en puente Android:", err);
        setPdfStatus("PDF listo. Pulsa Descargar / Compartir PDF.");
      }
    }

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
    } else if (!hasNativeBridge) {
      setPdfStatus("PDF listo. Elige Descargar PDF.");
    }
  } finally {
    document.body.classList.remove("exporting");
  }
}

/**
 * Conecta `#btnPrintPdf` para imprimir en navegador o exportar en WebView.
 * @param {HTMLElement} appEl
 */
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
      try {
        alert(`No se pudo generar el PDF en la app: ${detalle}`);
      } catch (_) {}
    } finally {
      btn.disabled = false;
      btn.textContent = textoOriginal;
    }
  });
}