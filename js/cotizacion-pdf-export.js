import { waitImages } from "./cotizacion-pdf-pagination.js";

/**
 * Mantiene la última URL de objeto (`blob:`) creada para el PDF actual.
 * Se revoca cada vez que se genera un nuevo archivo para evitar fugas de memoria
 * en el WebView de Android / navegador.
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
 * rechazadas no controladas, reflejándolos en `#pdfStatus` (útil cuando el
 * WebView no expone consola o bloquea `alert()`).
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
 * Detecta si la página se está ejecutando dentro de una app nativa Capacitor
 * o en un WebView embebido de Android (donde `window.print()` y las descargas
 * `blob:` suelen fallar silenciosamente).
 * @returns {boolean}
 */
export function esCapacitorWebView() {
  // Puente oficial de Capacitor cuando está inyectado en el entorno nativo.
  if (
    window.Capacitor &&
    (typeof window.Capacitor.isNativePlatform === "function"
      ? window.Capacitor.isNativePlatform()
      : window.Capacitor.getPlatform?.() !== "web")
  ) {
    return true;
  }

  // Respaldo por User-Agent para WebViews de Android sin puente Capacitor visible.
  const userAgent = navigator.userAgent || "";
  return /\bAndroid\b/i.test(userAgent) &&
    (/\bwv\b/i.test(userAgent) || /\bVersion\/4\.0\b/i.test(userAgent));
}

/**
 * Construye y muestra los controles posteriores a la generación del PDF en `#pdfActions`:
 * - Botón "Compartir PDF" si el entorno soporta `navigator.share` con archivos.
 * - Enlace "Descargar PDF" apuntando a `blob:`.
 *
 * NOTA DEL PUNTO CRÍTICO: En el WebView de Android de SalYaterApp, si `canShareFile`
 * es `false`, solo se renderiza el enlace `<a download="...pdf">` sobre `blob:`. Sin un
 * `DownloadListener` nativo en el APK, pulsar ese enlace no inicia descarga ni lanza error.
 *
 * @param {Blob} blob - Contenido binario del PDF generado.
 * @param {string} fileName - Nombre base del archivo (sin extensión `.pdf`).
 * @returns {{ file: File, canShareFile: boolean }}
 */
export function mostrarAccionesPdf(blob, fileName) {
  const actions = document.getElementById("pdfActions");
  const file = new File([blob], `${fileName}.pdf`, { type: "application/pdf" });

  // Liberar el Blob URL anterior antes de crear el nuevo.
  if (pdfObjectUrl) URL.revokeObjectURL(pdfObjectUrl);
  pdfObjectUrl = URL.createObjectURL(blob);

  // Limpiar acciones previas para evitar duplicados en reintentos.
  actions.replaceChildren();

  // Verificar soporte real para compartir archivos (algunos WebViews lanzan en `canShare`).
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

  // Fallback de descarga directa (limitado en WebViews sin DownloadListener).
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

/**
 * Renderiza el contenedor de páginas (`#app`) a un `Blob` PDF en el cliente usando
 * `html2pdf.js` (`html2canvas` + `jsPDF`), expone las acciones en `#pdfActions` e
 * intenta disparar `navigator.share` automáticamente si está disponible.
 *
 * @param {HTMLElement} appEl - Contenedor que agrupa las páginas `.page`.
 * @param {string} fileName - Nombre base del archivo PDF a exportar.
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
      scale: 1.5, // Balance entre nitidez y consumo de RAM en WebView Android.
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
    // Límite de 15s para evitar que el botón quede bloqueado indefinidamente si cuelga el canvas.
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
    // Restaurar sombras y márgenes de previsualización aunque falle la exportación.
    document.body.classList.remove("exporting");
  }
}

/**
 * Conecta el botón `#btnPrintPdf`:
 * - En navegador de escritorio/móvil estándar: dispara `window.print()`.
 * - En WebView de app: bloquea el botón durante la generación y llama a `generarPdfCliente`.
 *
 * @param {HTMLElement} appEl - Contenedor de páginas de la cotización.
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