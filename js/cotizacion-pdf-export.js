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
 * Convierte un `Blob` en un Data URL (`data:application/pdf;base64,...`)
 * para enviarlo al puente `@JavascriptInterface` de Android.
 * @param {Blob} blob
 * @returns {Promise<string>}
 */
function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("No se pudo leer el Blob PDF"));
    reader.readAsDataURL(blob);
  });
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
 * Construye y muestra los controles posteriores a la generación del PDF en `#pdfActions`:
 * - Si existe `window.AndroidPdfBridge`, el botón "Descargar / Compartir PDF" envía
 *   el PDF en base64 al código nativo de Android (`FileProvider` + `Intent.ACTION_SEND`).
 * - En navegadores/WebViews sin puente, expone "Compartir PDF" (si aplica) y el
 *   enlace `<a download>` sobre `blob:`.
 *
 * @param {Blob} blob - Contenido binario del PDF generado.
 * @param {string} fileName - Nombre base del archivo (sin extensión `.pdf`).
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

  if (androidBridge) {
    const nativeButton = document.createElement("button");
    nativeButton.type = "button";
    nativeButton.textContent = "Descargar / Compartir PDF";
    nativeButton.addEventListener("click", async () => {
      try {
        setPdfStatus("Enviando PDF a Android...");
        const dataUrl = await blobToDataUrl(blob);
        androidBridge.saveAndSharePdf(dataUrl, fileName);
      } catch (err) {
        console.error("Error enviando PDF a Android:", err);
        setPdfStatus(`No se pudo enviar el PDF a Android: ${err?.message || String(err)}`, true);
      }
    });
    actions.appendChild(nativeButton);
  } else {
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
 * Renderiza el contenedor de páginas (`#app`) a un `Blob` PDF en el cliente usando
 * `html2pdf.js` (`html2canvas` + `jsPDF`), expone las acciones en `#pdfActions` e
 * intenta disparar `navigator.share` o el puente nativo de Android.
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
    } else if (hasNativeBridge) {
      try {
        const dataUrl = await blobToDataUrl(blob);
        getAndroidPdfBridge()?.saveAndSharePdf(dataUrl, fileName);
        setPdfStatus("PDF enviado al selector de Android.");
        return;
      } catch (err) {
        console.error("Error en puente Android:", err);
        setPdfStatus("PDF listo. Pulsa Descargar / Compartir PDF.");
      }
    } else {
      setPdfStatus("PDF listo. Elige Descargar PDF.");
    }
  } finally {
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
```[cite: 7]

Cuando subas este cambio a [SalYater](https://github.com/albundyga/SalYater) y esperes el despliegue en [All workflows](https://github.com/albundyga/SalYater/actions), recompila el APK con el `MainActivity.java` y el `FileProvider` configurados[cite: 6].