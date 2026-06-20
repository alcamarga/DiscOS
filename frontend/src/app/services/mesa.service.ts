import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  crearConsumoVacio,
  LineaSeparacionPayload,
  Mesa,
  normalizarRespuestaConsumo,
  OpcionesFacturaMesa,
  PayloadFacturaMesa,
  PayloadProductoMesa,
  PayloadSepararCuenta,
  PayloadUnirMesas,
  PedidoConsumoMesa,
  RespuestaConsumoMesa,
  RespuestaFacturaMesa,
  RespuestaSepararCuenta,
  RespuestaUnirMesas,
} from '../models/mesa.model';

/** Re-export para compatibilidad con imports existentes desde el servicio. */
export type {
  ArticuloLineaMesa,
  ConsumoGrupoMeta,
  ConsumoSubcuentasMeta,
  GrupoMesaDto,
  LineaSeparacionPayload,
  Mesa,
  OpcionesFacturaMesa,
  PayloadFacturaMesa,
  PayloadProductoMesa,
  PayloadSepararCuenta,
  PayloadUnirMesas,
  PedidoConsumoMesa,
  PestanaConsumoMesa,
  RespuestaConsumoMesa,
  RespuestaFacturaMesa,
  RespuestaSepararCuenta,
  RespuestaUnirMesas,
  SubcuentaConsumo,
} from '../models/mesa.model';

@Injectable({ providedIn: 'root' })
export class MesaService {
  private readonly apiUrl = `${environment.apiUrl}/mesas`;
  private readonly facturasUrl = `${environment.apiUrl}/facturas`;

  constructor(private http: HttpClient) { }

  private claveConsumo(mesaId: number): string {
    return `mesa_consumo_${mesaId}`;
  }

  guardarConsumoLocal(mesaId: number, datos: RespuestaConsumoMesa): void {
    localStorage.setItem(this.claveConsumo(mesaId), JSON.stringify(datos));
  }

  obtenerMesas(): Observable<Mesa[]> {
    return this.http.get<Mesa[]>(this.apiUrl);
  }

  actualizarEstado(id: number, estado: string): Observable<unknown> {
    return this.http.patch<unknown>(`${this.apiUrl}/${id}/estado`, { estado });
  }

  obtenerConsumoLocal(mesaId: number): Observable<RespuestaConsumoMesa> {
    const data = localStorage.getItem(this.claveConsumo(mesaId));
    if (!data) {
      return of(crearConsumoVacio(mesaId));
    }
    try {
      const parsed = JSON.parse(data) as Partial<RespuestaConsumoMesa>;
      return of(normalizarRespuestaConsumo(mesaId, parsed));
    } catch {
      return of(crearConsumoVacio(mesaId));
    }
  }

  obtenerConsumoMesa(mesaId: number): Observable<RespuestaConsumoMesa> {
    const id = Number(mesaId);
    if (!Number.isFinite(id) || id <= 0) {
      return of(crearConsumoVacio(id));
    }
    return this.http.get<RespuestaConsumoMesa>(`${this.apiUrl}/${id}/consumo`);
  }

  unirMesasApi(mesaIds: number[], mesaAnfitrionaId: number): Observable<RespuestaUnirMesas> {
    const body: PayloadUnirMesas = {
      mesa_ids: mesaIds,
      mesa_anfitriona_id: mesaAnfitrionaId,
    };
    return this.http.post<RespuestaUnirMesas>(`${this.apiUrl}/unir`, body);
  }

  /**
   * Revierte la unión de mesas activas: separa items, reabre mesas hijas y cierra el grupo.
   */
  desunirMesasApi(grupoMesaId: number): Observable<{ status: string; message: string }> {
    return this.http.post<{ status: string; message: string }>(`${this.apiUrl}/desunir`, { grupo_mesa_id: grupoMesaId });
  }

  /** Crea subcuenta moviendo líneas del pedido padre (Fase C.1). */
  separarCuentaApi(
    mesaId: number,
    etiqueta: string,
    lineas: LineaSeparacionPayload[],
  ): Observable<RespuestaSepararCuenta> {
    const body: PayloadSepararCuenta = { etiqueta, lineas };
    return this.http.post<RespuestaSepararCuenta>(`${this.apiUrl}/${mesaId}/separar`, body);
  }

  agregarProductoAMesa(mesaId: number, producto: PayloadProductoMesa): Observable<unknown> {
    const id = Number(mesaId);
    const body = {
      producto_id: producto.producto_id,
      nombre: producto.nombre,
      precio: producto.precio,
      cantidad: producto.cantidad ?? 1,
    };
    return this.http.post<unknown>(`${this.apiUrl}/${id}/agregar`, body);
  }

  modificarCantidadMesa(
    mesaId: number,
    lineaId: string,
    operacion: 'sumar' | 'restar',
  ): Observable<unknown> {
    return this.http.post<unknown>(`${this.apiUrl}/${mesaId}/cantidad`, {
      linea_id: lineaId,
      operacion,
    });
  }

  /**
   * Modifica el precio de una línea. Requiere PIN de seguridad.
   * El PIN se valida tanto en frontend (UX) como en backend (seguridad).
   */
  modificarPrecioMesa(mesaId: number, lineaId: string, nuevoPrecio: number, pin: string): Observable<unknown> {
    return this.http.post<unknown>(`${this.apiUrl}/${mesaId}/precio`, {
      linea_id: lineaId,
      nuevo_precio: nuevoPrecio,
      pin: pin,
    });
  }

  agregarProductoLocal(mesaId: number, producto: PayloadProductoMesa): void {
    const consumo = this.leerConsumoCache(mesaId);
    const index = consumo.pedido.articulos.findIndex((p) => p.producto_id === producto.producto_id);
    if (index > -1) {
      consumo.pedido.articulos[index].cantidad += 1;
    } else {
      consumo.pedido.articulos.push({ ...producto, cantidad: producto.cantidad ?? 1 });
    }
    consumo.pedido.total = consumo.pedido.articulos.reduce(
      (sum, p) => sum + p.precio * p.cantidad,
      0,
    );
    consumo.tiene_consumo = true;
    this.recalcularTotalPendienteLocal(consumo);
    this.guardarConsumoLocal(mesaId, consumo);
  }

  sincronizarPedidoDesdeRespuesta(mesaId: number, res: RespuestaConsumoMesa | unknown): void {
    const data = res as RespuestaConsumoMesa;
    if (!data?.pedido) {
      return;
    }
    this.guardarConsumoLocal(mesaId, normalizarRespuestaConsumo(mesaId, data));
  }

  /** Persiste GET /consumo o respuesta de separar en caché local. */
  sincronizarConsumoCompleto(mesaId: number, res: Partial<RespuestaConsumoMesa>): void {
    this.guardarConsumoLocal(mesaId, normalizarRespuestaConsumo(mesaId, res));
  }

  sincronizarUnionEnCache(respuesta: RespuestaUnirMesas, mesaIdsFallback?: number[]): void {
    const mesaIds = Array.isArray(respuesta.mesa_ids)
      ? respuesta.mesa_ids
      : Array.isArray(mesaIdsFallback)
        ? mesaIdsFallback
        : [];

    const anfitrionaId =
      respuesta.mesa_anfitriona_id ??
      respuesta.grupo_mesa?.mesa_anfitriona_id ??
      mesaIds[0];

    if (anfitrionaId == null) {
      return;
    }

    const consumoBase: RespuestaConsumoMesa = normalizarRespuestaConsumo(anfitrionaId, {
      mesa_id: anfitrionaId,
      tiene_consumo: (respuesta.pedido.articulos?.length ?? 0) > 0,
      pedido: respuesta.pedido,
      grupo_mesa_id: respuesta.grupo_mesa?.id ?? null,
      mesa_anfitriona_id: anfitrionaId,
      mesas_del_grupo: mesaIds,
      numeros_mesas_grupo: Array.isArray(respuesta.numeros_mesas) ? respuesta.numeros_mesas : [],
      es_grupo_activo: true,
      subcuentas: [],
      tiene_subcuentas: false,
      total_pendiente_mesa: respuesta.pedido.total ?? 0,
    });

    if (mesaIds.length === 0) {
      this.guardarConsumoLocal(anfitrionaId, consumoBase);
      return;
    }

    for (const id of mesaIds) {
      this.guardarConsumoLocal(id, { ...consumoBase, mesa_id: id });
    }
  }

  sincronizarSeparacionEnCache(mesaId: number, respuesta: RespuestaSepararCuenta): void {
    this.sincronizarConsumoCompleto(mesaId, {
      mesa_id: mesaId,
      tiene_consumo: true,
      pedido: respuesta.pedido_padre,
      subcuentas: respuesta.subcuentas,
      tiene_subcuentas: respuesta.tiene_subcuentas,
      total_pendiente_mesa: respuesta.total_pendiente_mesa,
    });
  }

  /**
   * Factura cuenta principal o subcuenta (Fase C.2).
   * Sin pedidoId → pedido padre de la mesa.
   */
  facturarMesa(
    mesaId: number,
    metodoPago: string,
    opciones?: OpcionesFacturaMesa,
  ): Observable<RespuestaFacturaMesa> {
    const cache = this.leerConsumoCache(mesaId);
    const pedidoFactura: PedidoConsumoMesa =
      opciones?.pedidoSnapshot ??
      (opciones?.pedidoId != null
        ? cache.subcuentas.find((s) => s.id === opciones.pedidoId) ?? cache.pedido
        : cache.pedido);

    const payload: PayloadFacturaMesa = {
      mesa_id: mesaId,
      metodo_pago: metodoPago,
      fecha: new Date().toISOString(),
      pedido: {
        total: pedidoFactura.total,
        articulos: pedidoFactura.articulos,
      },
    };

    if (opciones?.pedidoId != null) {
      payload.pedido_id = opciones.pedidoId;
    }

    return this.http.post<RespuestaFacturaMesa>(this.facturasUrl, payload);
  }

  private leerConsumoCache(mesaId: number): RespuestaConsumoMesa {
    const raw = localStorage.getItem(this.claveConsumo(mesaId));
    if (!raw) {
      return crearConsumoVacio(mesaId);
    }
    try {
      return normalizarRespuestaConsumo(mesaId, JSON.parse(raw));
    } catch {
      return crearConsumoVacio(mesaId);
    }
  }

  private recalcularTotalPendienteLocal(consumo: RespuestaConsumoMesa): void {
    const totalSubs = consumo.subcuentas.reduce((sum, s) => sum + (s.total ?? 0), 0);
    consumo.total_pendiente_mesa = (consumo.pedido.total ?? 0) + totalSubs;
    consumo.tiene_subcuentas = consumo.subcuentas.length > 0;
  }

  obtenerReporteDiario(): Observable<unknown> {
    return this.http.get<unknown>(`${environment.apiUrl}/reporte/diario`);
  }

  realizarCierreCaja(): Observable<unknown> {
    return this.http.post<unknown>(`${environment.apiUrl}/reporte/cierre`, {});
  }

  /**
   * Historial de ventas con paginación.
   * Retorna { total, limit, offset, registros }.
   */
  obtenerHistorialVentas(mesaId?: number, limite = 50, offset = 0): Observable<any> {
    let url = `${environment.apiUrl}/historial-ventas?limite=${limite}&offset=${offset}`;
    if (mesaId) {
      url += `&mesa_id=${mesaId}`;
    }
    return this.http.get<any>(url);
  }

  obtenerHistorialCierres(): Observable<unknown[]> {
    return this.http.get<unknown[]>(`${environment.apiUrl}/reporte/cierres`);
  }

  /**
   * Elimina (cancela) una subcuenta pendiente y devuelve sus líneas al pedido padre.
   * Fase 2 — UX: Gestión de divisiones de cuentas.
   */
  eliminarSubcuentaApi(mesaId: number, subcuentaId: number): Observable<any> {
    return this.http.delete<any>(`${this.apiUrl}/${mesaId}/subcuentas/${subcuentaId}`);
  }

  /**
   * Pago directo: mesa individual → POST /api/facturas;
   * grupo activo → POST /api/grupos/:grupoMesaId/pagar.
   */
  facturarMesaDirecto(
    mesaId: number,
    grupoMesaId?: number | null,
  ): Observable<{ status: string; message?: string; venta_id?: number }> {
    const url = grupoMesaId
      ? `${environment.apiUrl}/grupos/${grupoMesaId}/pagar`
      : this.facturasUrl;

    return this.http.post<{ status: string; message?: string; venta_id?: number }>(
      url,
      { mesa_id: mesaId },
    );
  }
}
