/**
 * Cliente HTTP mínimo para PostgREST y RPC de Supabase (sb.js).
 *
 * Responsabilidad: encapsular autenticación, normalización de rutas,
 * serialización del cuerpo y manejo unificado de errores. No conoce reglas
 * de negocio ni manipula el DOM.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

// Construye un objeto nuevo por llamada para no mutar cabeceras compartidas
function buildHeaders(extraHeaders = {}) {
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    "Content-Type": "application/json",
    ...extraHeaders,
  };
}

// Evita dobles barras al concatenar con /rest/v1/
function normalizePath(path) {
  return String(path || "").replace(/^\/+/, "");
}

// Solo serializa a JSON objetos planos; respeta strings, FormData y URLSearchParams
function serializeBody(body, headers) {
  if (body == null) return undefined;
  if (
    typeof body === "string" ||
    body instanceof FormData ||
    body instanceof URLSearchParams
  ) {
    return body;
  }
  if (!headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  return JSON.stringify(body);
}

/**
 * Ejecuta una petición contra el endpoint REST de Supabase (/rest/v1/<path>).
 * Lee el cuerpo como texto primero para tolerar respuestas vacías (204/DELETE)
 * y adjunta `status`, `path` y `payload` al Error si la respuesta no es OK.
 */
export async function sb(path, opts = {}) {
  const cleanPath = normalizePath(path);
  const url = `${SUPABASE_URL}/rest/v1/${cleanPath}`;
  const headers = buildHeaders(opts.headers || {});

  const fetchOpts = {
    method: opts.method || (opts.body ? "POST" : "GET"),
    ...opts,
    headers,
    body: serializeBody(opts.body, headers),
  };

  const res = await fetch(url, fetchOpts);
  const rawText = await res.text();

  let parsed = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = rawText;
    }
  }

  if (!res.ok) {
    const detail =
      typeof parsed === "object" && parsed !== null
        ? parsed.message || parsed.details || parsed.hint || parsed.error || JSON.stringify(parsed)
        : rawText || res.statusText;
    const err = new Error(`Supabase REST ${res.status} (${cleanPath}): ${detail}`);
    err.status = res.status;
    err.path = cleanPath;
    err.payload = parsed;
    throw err;
  }

  return parsed;
}

/**
 * Invoca una función SQL expuesta como RPC (p. ej. `guardar_pedido_con_detalles`).
 * Acepta tanto `fnName` como `rpc/fnName` para evitar duplicar prefijos.
 */
export async function sbRpc(fnName, params = {}, opts = {}) {
  const cleanFn = normalizePath(fnName).replace(/^rpc\//, "");
  return sb(`rpc/${cleanFn}`, {
    method: "POST",
    ...opts,
    body: params,
  });
}