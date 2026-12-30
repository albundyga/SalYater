/**
 * Capa de acceso a datos y orquestación para Pedidos (pedidos-service.js).
 *
 * Responsabilidad: aislar las consultas REST y la invocación al RPC
 * `public.guardar_pedido_con_detalles` frente a `pedidos-ui.js`. No manipula
 * el DOM ni muestra alertas; devuelve estructuras listas para renderizar.
 */
import { sb, sbRpc } from "./sb.js";
import { normCode, validarLineasDocumento, toNum } from "./calc-documento.js";
import { fetchAllPages } from "./paginated-query.js";

/**
 * Carga en paralelo los catálogos base (clientes, empleados, productos) y
 * preconstruye mapas de búsqueda rápida para evitar re-indexar en la UI.
 */
export async function loadCatalogs() {
  const [clientes, empleados, productos] = await Promise.all([
    sb("clientes?select=idcliente,nombrecompania,direccion,telefono,rif&order=nombrecompania.asc"),
    sb("empleados?select=idempleado,nombre&order=nombre.asc"),
    fetchAllPages(
      "productos?select=codigo,nombreproducto,preciounidad&order=nombreproducto.asc"
    ),
  ]);

  const clientesRows = Array.isArray(clientes) ? clientes : [];
  const empleadosRows = Array.isArray(empleados) ? empleados : [];
  const productosList = Array.isArray(productos) ? productos : [];

  // Claves normalizadas para alinear búsquedas con la PK compuesta (idpedido, codigo)
  const clientesMap = new Map(clientesRows.map((c) => [String(c.idcliente), c]));
  const productosMap = new Map(productosList.map((p) => [normCode(p.codigo), p]));

  return {
    clientes: clientesRows,
    empleados: empleadosRows,
    productosList,
    clientesMap,
    productosMap,
  };
}

/**
 * Obtiene el índice reciente de pedidos para poblar el selector y calcular
 * los límites de navegación (◀ / ▶).
 */
export async function loadPedidoList(limit = 300) {
  const rows = await sb(
    `pedidos?select=idpedido,factura&order=idpedido.desc&limit=${encodeURIComponent(limit)}`
  );
  const list = Array.isArray(rows) ? rows : [];

  return {
    rows: list,
    ids: list.map((r) => String(r.idpedido)),
  };
}

/**
 * Carga cabecera, detalles y nombres de respaldo de un pedido en paralelo.
 * El fallo en `vista_pedido_impresion` es no bloqueante para no impedir editar
 * un pedido si la vista no tiene filas o falla algún campo auxiliar.
 */
export async function loadPedido(idpedido) {
  if (!idpedido) return null;

  const encId = encodeURIComponent(idpedido);
  const [pedidos, detalles, vistaRows] = await Promise.all([
    sb(`pedidos?idpedido=eq.${encId}`),
    sb(`detalles_pedidos?idpedido=eq.${encId}&order=codigo.asc`),
    sb(`vista_pedido_impresion?idpedido=eq.${encId}&select=codigo,nombreproducto`).catch(() => []),
  ]);

  const pedido = Array.isArray(pedidos) ? pedidos[0] || null : null;
  if (!pedido) return null;

  const fallbackNames = new Map(
    (Array.isArray(vistaRows) ? vistaRows : []).map((v) => [normCode(v.codigo), v.nombreproducto])
  );

  return {
    pedido,
    detalles: Array.isArray(detalles) ? detalles : [],
    fallbackNames,
  };
}

/**
 * Valida y normaliza cabecera y líneas antes de ejecutar el guardado atómico
 * en PostgreSQL vía RPC (`guardar_pedido_con_detalles`).
 *
 * Contratos clave:
 * - En `edit` se omite `idcliente` de `p_cabecera` para respetar el bloqueo de UI.
 * - `factura` y `observaciones` vacíos se envían como `null` (no `""`).
 * - Los precios permanecen en divisas (sin multiplicar por `tasacambio`).
 */
export async function savePedido({ mode, idpedido, cabecera, items }) {
  // Falla rápido en cliente (sin consumir RPC) si faltan líneas o hay códigos repetidos
  const validacion = validarLineasDocumento(items, "precioventa");
  if (!validacion.ok) {
    throw new Error(validacion.error);
  }

  const isEdit = mode === "edit";
  const pIdPedido = isEdit ? Number(idpedido) : null;

  if (isEdit && (!Number.isFinite(pIdPedido) || pIdPedido <= 0)) {
    throw new Error("ID de pedido inválido para edición.");
  }

  const idempleado = Number(cabecera?.idempleado);
  if (!Number.isFinite(idempleado) || idempleado <= 0) {
    throw new Error("Debes seleccionar un empleado válido.");
  }

  const pCabecera = {
    ...(isEdit ? {} : { idcliente: String(cabecera?.idcliente ?? "").trim() }),
    idempleado,
    fecha: cabecera?.fecha,
    factura:
      cabecera?.factura === "" || cabecera?.factura == null
        ? null
        : Number(cabecera.factura),
    tasacambio: toNum(cabecera?.tasacambio, 1),
    cancelado: Boolean(cabecera?.cancelado),
    observaciones:
      cabecera?.observaciones && String(cabecera.observaciones).trim() !== ""
        ? String(cabecera.observaciones).trim()
        : null,
  };

  const pDetalles = validacion.lineas.map((l) => ({
    codigo: l.codigo,
    cantidad: l.cantidad,
    precioventa: l.precio,
    descuento: l.descuento,
    fraccioniva: l.fraccioniva,
  }));

  return sbRpc("guardar_pedido_con_detalles", {
    p_idpedido: pIdPedido,
    p_cabecera: pCabecera,
    p_detalles: pDetalles,
  });
}