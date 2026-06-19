/** Modelo de impuesto configurable (Fase 2 — Gestión de Impuestos). */
export interface Impuesto {
  id: number;
  nombre: string;
  tasa: number;
  global_flag: boolean;
  globalFlag: boolean;
  activo: boolean;
  categorias: string[];
  created_at?: string;
  updated_at?: string;
}

/** Respuesta del endpoint GET /api/impuestos. */
export interface RespuestaImpuestos {
  impuestos: Impuesto[];
}
