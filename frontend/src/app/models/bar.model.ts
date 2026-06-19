/** Línea de comanda para el panel de bar. */
export interface ArticuloBar {
  linea_id: string;
  nombre: string;
  cantidad: number;
  precio: number;
  producto_id: number;
}

/** Comanda activa en el panel de bar. */
export interface ComandaActiva {
  pedido_id: number;
  mesa_id: number;
  numero_mesa: number;
  estado: string;
  total: number;
  tipo: string;
  fecha: string | null;
  tiempo_transcurrido: number;
  tiempo_formateado: string;
  cantidad_articulos: number;
  articulos: ArticuloBar[];
}

/** Respuesta de GET /api/comandas-activas. */
export interface RespuestaComandasActivas {
  comandas: ComandaActiva[];
  total: number;
}
