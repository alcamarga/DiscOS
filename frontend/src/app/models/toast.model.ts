import { ProductoAlertaStock } from './producto.model';

/** Español: tipos visuales | English: visual toast variants */
export type ToastTipo = 'info' | 'warning' | 'stock';

/** Español: notificación no bloqueante | English: non-blocking toast payload */
export interface ToastNotificacion {
  id: string;
  titulo: string;
  subtitulo?: string;
  productos?: ProductoAlertaStock[];
  persistente: boolean;
  tipo: ToastTipo;
}
