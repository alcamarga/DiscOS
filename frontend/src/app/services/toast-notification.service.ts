import { Injectable, signal } from '@angular/core';
import { ProductoAlertaStock } from '../models/producto.model';
import { ToastNotificacion, ToastTipo } from '../models/toast.model';

/** Español: id fijo para no duplicar alertas de stock | English: fixed id avoids duplicate stock toasts */
const STOCK_TOAST_ID = 'alerta-bajo-stock-pos';

@Injectable({
  providedIn: 'root',
})
export class ToastNotificationService {
  private readonly toastsSignal = signal<ToastNotificacion[]>([]);
  /** Español: evita re-mostrar si el usuario cerró manualmente | English: skip re-open after manual dismiss */
  private alertaStockDescartada = false;

  /** Español: lista reactiva de toasts visibles | English: reactive visible toast list */
  readonly toasts = this.toastsSignal.asReadonly();

  /** Español: muestra toast genérico | English: show generic toast */
  mostrar(payload: {
    titulo: string;
    subtitulo?: string;
    productos?: ProductoAlertaStock[];
    persistente?: boolean;
    tipo?: ToastTipo;
    id?: string;
  }): string {
    const id = payload.id ?? this.generarId();
    const toast: ToastNotificacion = {
      id,
      titulo: payload.titulo,
      subtitulo: payload.subtitulo,
      productos: payload.productos,
      persistente: payload.persistente ?? false,
      tipo: payload.tipo ?? 'info',
    };

    const restantes = this.toastsSignal().filter((item) => item.id !== id);
    this.toastsSignal.set([...restantes, toast]);
    return id;
  }

  /** Español: cierra toast por id | English: dismiss toast by id */
  cerrar(id: string, manual = false): void {
    if (id === STOCK_TOAST_ID && manual) {
      this.alertaStockDescartada = true;
    }
    this.toastsSignal.update((lista) => lista.filter((item) => item.id !== id));
  }

  /** Español: limpia todos los toasts | English: clear all toasts */
  limpiar(): void {
    this.toastsSignal.set([]);
  }

  /**
   * Español: alerta proactiva de inventario en POS
   * English: proactive POS low-stock toast (persistent until dismissed)
   */
  mostrarAlertaBajoStock(productos: ProductoAlertaStock[]): void {
    if (!productos.length) {
      this.alertaStockDescartada = false;
      this.cerrar(STOCK_TOAST_ID);
      return;
    }

    if (this.alertaStockDescartada) {
      return;
    }

    const toast: ToastNotificacion = {
      id: STOCK_TOAST_ID,
      titulo: 'Productos en riesgo de agotarse',
      subtitulo: 'Low stock — review bar inventory',
      productos: [...productos],
      persistente: true,
      tipo: 'stock',
    };

    const restantes = this.toastsSignal().filter((item) => item.id !== STOCK_TOAST_ID);
    this.toastsSignal.set([...restantes, toast]);
  }

  private generarId(): string {
    return `toast-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }
}
