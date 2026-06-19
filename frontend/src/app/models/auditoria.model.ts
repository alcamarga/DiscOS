/**
 * Modelos para el módulo de auditoría de operaciones críticas.
 * Fase 1 — Seguridad y Control.
 */

export interface RegistroAuditoria {
  id: number;
  timestamp: string | null;
  usuario_id: number | null;
  usuario_email: string | null;
  accion: string;
  entidad_tipo: string | null;
  entidad_id: number | null;
  detalle: string | null;
  ip_address: string | null;
}

export interface RespuestaAuditoria {
  total: number;
  limit: number;
  offset: number;
  registros: RegistroAuditoria[];
}

/** Mapa descriptivo de códigos de acción a texto legible. */
export const MAPA_ACCIONES: Record<string, string> = {
  cambio_precio: 'Cambio de precio',
  pago_factura: 'Pago de factura',
  pago_grupo: 'Pago de grupo',
  apertura_mesa: 'Apertura de mesa',
  cierre_mesa: 'Cierre de mesa',
  crear_subcuenta: 'Crear subcuenta',
  unir_mesas: 'Unir mesas',
  login: 'Inicio de sesión',
  pin_fallido: 'PIN incorrecto',
};
