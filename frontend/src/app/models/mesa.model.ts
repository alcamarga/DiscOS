/**
 * Modelos de mesas, consumo, unión de grupos y subcuentas — Seasons Club POS.
 * Contrato: GET /consumo, POST /mesas/unir, POST /mesas/:id/separar, POST /facturas (Fase C).
 */

/** Mesa física del mapa (GET /api/mesas). */
export interface Mesa {
  id: number;
  numero_mesa: number;
  estado: 'LIBRE' | 'OCUPADA' | string;
  grupo_mesa_id?: number | null;
}

/** Línea de comanda tal como la expone el backend (PedidoLinea / articulos_json). */
export interface ArticuloLineaMesa {
  linea_id?: string;
  producto_id: number;
  nombre: string;
  precio: number;
  cantidad: number;
  mesa_origen_id?: number | null;
  mesa_origen_numero?: number | null;
}

/** Pedido abierto: individual, maestra o subcuenta. */
export interface PedidoConsumoMesa {
  id?: number;
  mesa_id?: number;
  total: number;
  estado?: string;
  tipo?: 'individual' | 'maestra' | 'subcuenta' | string;
  grupo_mesa_id?: number | null;
  pedido_padre_id?: number | null;
  etiqueta?: string | null;
  articulos: ArticuloLineaMesa[];
}

/** Subcuenta pendiente (mismo shape que pedido en GET /consumo). */
export type SubcuentaConsumo = PedidoConsumoMesa;

/** Metadatos de grupo activo (GET /consumo). */
export interface ConsumoGrupoMeta {
  grupo_mesa_id: number | null;
  mesa_anfitriona_id: number | null;
  mesas_del_grupo: number[];
  numeros_mesas_grupo: number[];
  es_grupo_activo: boolean;
}

/** Metadatos de subcuentas (GET /consumo — Fase C). */
export interface ConsumoSubcuentasMeta {
  subcuentas: SubcuentaConsumo[];
  tiene_subcuentas: boolean;
  total_pendiente_mesa: number;
}

/** Respuesta completa de GET /api/mesas/:id/consumo. */
export interface RespuestaConsumoMesa extends ConsumoGrupoMeta, ConsumoSubcuentasMeta {
  mesa_id: number;
  tiene_consumo: boolean;
  pedido: PedidoConsumoMesa;
}

/** Ítem para POST /mesas/:id/separar. */
export interface LineaSeparacionPayload {
  linea_id: string;
  cantidad?: number;
}

/** Body de POST /api/mesas/:id/separar. */
export interface PayloadSepararCuenta {
  etiqueta: string;
  lineas: LineaSeparacionPayload[];
}

/** Respuesta de POST /api/mesas/:id/separar. */
export interface RespuestaSepararCuenta {
  status: 'success' | 'error';
  message: string;
  subcuenta: PedidoConsumoMesa;
  pedido_padre: PedidoConsumoMesa;
  lineas_movidas: number;
  subcuentas: SubcuentaConsumo[];
  tiene_subcuentas: boolean;
  total_pendiente_mesa: number;
}

/** Opciones al facturar una mesa. */
export interface OpcionesFacturaMesa {
  /** Si se envía, factura esa subcuenta (o el padre si coincide). */
  pedidoId?: number;
  /** Totales/artículos explícitos (p. ej. pestaña subcuenta activa). */
  pedidoSnapshot?: PedidoConsumoMesa;
}

/** Body de POST /api/facturas. */
export interface PayloadFacturaMesa {
  mesa_id: number;
  metodo_pago: string;
  pedido_id?: number;
  pedido?: {
    total?: number;
    articulos?: ArticuloLineaMesa[];
  };
  fecha?: string;
}

/** Respuesta de POST /api/facturas (Fase C.2). */
export interface RespuestaFacturaMesa {
  status: 'success' | 'error';
  message: string;
  venta_id: number;
  historial_id: number;
  pedido_facturado_id?: number;
  mesa_estado?: 'LIBRE' | 'OCUPADA' | string;
}

/** Payload para agregar producto a una comanda. */
export interface PayloadProductoMesa {
  producto_id: number;
  nombre: string;
  precio: number;
  cantidad?: number;
}

/** Grupo de mesas unidas (POST /mesas/unir). */
export interface GrupoMesaDto {
  id: number;
  mesa_anfitriona_id: number;
  estado: string;
  created_at?: string | null;
  closed_at?: string | null;
}

/** Body de POST /api/mesas/unir. */
export interface PayloadUnirMesas {
  mesa_ids: number[];
  mesa_anfitriona_id: number;
}

/** Respuesta de POST /api/mesas/unir. */
export interface RespuestaUnirMesas {
  status: 'success' | 'error';
  message: string;
  grupo_mesa: GrupoMesaDto;
  mesa_anfitriona_id: number;
  mesa_ids: number[];
  numeros_mesas: number[];
  pedido_maestro_id: number;
  pedidos_fusionados: number[];
  lineas_movidas: number;
  pedido: PedidoConsumoMesa;
}

/** Metadatos de grupo vacíos (mesa individual). */
export const CONSUMO_GRUPO_VACIO: ConsumoGrupoMeta = {
  grupo_mesa_id: null,
  mesa_anfitriona_id: null,
  mesas_del_grupo: [],
  numeros_mesas_grupo: [],
  es_grupo_activo: false,
};

/** Metadatos de subcuentas vacíos. */
export const CONSUMO_SUBCUENTAS_VACIO: ConsumoSubcuentasMeta = {
  subcuentas: [],
  tiene_subcuentas: false,
  total_pendiente_mesa: 0,
};

/** Consumo vacío por defecto (fallback local / mesa sin comanda). */
export function crearConsumoVacio(mesaId: number): RespuestaConsumoMesa {
  return {
    mesa_id: mesaId,
    tiene_consumo: false,
    pedido: { total: 0, articulos: [] },
    ...CONSUMO_GRUPO_VACIO,
    ...CONSUMO_SUBCUENTAS_VACIO,
  };
}

/** Normaliza respuesta HTTP o caché al contrato RespuestaConsumoMesa. */
export function normalizarRespuestaConsumo(
  mesaId: number,
  data: Partial<RespuestaConsumoMesa> | null | undefined,
): RespuestaConsumoMesa {
  const base = crearConsumoVacio(mesaId);
  if (!data) {
    return base;
  }

  return {
    ...base,
    ...data,
    mesa_id: data.mesa_id ?? mesaId,
    tiene_consumo: data.tiene_consumo ?? base.tiene_consumo,
    pedido: {
      ...base.pedido,
      ...data.pedido,
      total: data.pedido?.total ?? 0,
      articulos: data.pedido?.articulos ?? [],
    },
    grupo_mesa_id: data.grupo_mesa_id ?? null,
    mesa_anfitriona_id: data.mesa_anfitriona_id ?? null,
    mesas_del_grupo: data.mesas_del_grupo ?? [],
    numeros_mesas_grupo: data.numeros_mesas_grupo ?? [],
    es_grupo_activo: data.es_grupo_activo ?? false,
    subcuentas: data.subcuentas ?? [],
    tiene_subcuentas: data.tiene_subcuentas ?? false,
    total_pendiente_mesa: data.total_pendiente_mesa ?? data.pedido?.total ?? 0,
  };
}

/** Identificador de pestaña en el modal de mesas (C.3). */
export type PestanaConsumoMesa = 'principal' | number;
