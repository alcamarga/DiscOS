/**
 * -------------------------------------------------------------
 * 🌌 SEASONS CLUB APP - FRONTEND SERVICES
 * -------------------------------------------------------------
 * @file        mesa.component.ts
 * @description Gestión lógica de mesas, consumo y rentabilidad.
 * @author      Camilo Martinez Galarza <Developer>
 * @version     1.3.0 — Fase C.3: tabs subcuentas + modo dividir
 * -------------------------------------------------------------
 */

import { ChangeDetectorRef, Component, HostListener, OnDestroy, OnInit, inject } from '@angular/core';
import { Subscription, finalize } from 'rxjs';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { InventarioService } from '../../services/inventario.service';
import { ToastNotificationService } from '../../services/toast-notification.service';
import { MesaService } from '../../services/mesa.service';
import { CajonService } from '../../services/cajon.service';
import {
  ArticuloLineaMesa,
  ConsumoGrupoMeta,
  CONSUMO_GRUPO_VACIO,
  crearConsumoVacio,
  Mesa,
  PedidoConsumoMesa,
  PestanaConsumoMesa,
  RespuestaConsumoMesa,
  RespuestaFacturaMesa,
} from '../../models/mesa.model';
import { FacturaPrintComponent } from '../factura-print/factura-print.component';
import { PagoComponent, ConfirmacionPagoEfectivo } from '../pago/pago.component';
import { Producto, ProductoAlertaStock } from '../../models/producto.model';
import { AuthService } from '../../services/auth.service';

type ModoMapa = 'normal' | 'unir';

@Component({
  selector: 'app-mesas',
  standalone: true,
  imports: [CommonModule, FormsModule, FacturaPrintComponent, PagoComponent],
  templateUrl: './mesas.component.html',
  styleUrls: ['./mesas.component.scss']
})
export class MesasComponent implements OnInit, OnDestroy {
  mostrarModal = false;
  mostrarModalPago = false;
  mesaSeleccionada: Mesa | null = null;
  cargandoAccionMesa = false;
  cargando = false;
  mesas: Mesa[] = [];

  /** Modo mapa: comanda normal vs selección para unir mesas. */
  modoMapa: ModoMapa = 'normal';
  mesasSeleccionadasUnion = new Set<number>();
  mesaAnfitrionaId: number | null = null;
  cargandoUnion = false;
  errorUnion: string | null = null;
  private ordenSeleccionUnion: number[] = [];

  /** Fase 2 — UX: toggle de visibilidad del valor total (oculto por defecto). */
  totalVisible = false;
  private totalVisibleTimeout: ReturnType<typeof setTimeout> | null = null;

  /** Snapshot completo de GET /consumo (padre + subcuentas). */
  consumoActual: RespuestaConsumoMesa | null = null;
  pestanaActiva: PestanaConsumoMesa = 'principal';
  modoDividir = false;
  lineasSeleccionadasDividir = new Set<string>();
  etiquetaNuevaSubcuenta = '';
  cargandoSeparacion = false;
  errorSeparacion: string | null = null;

  productosReales: ArticuloLineaMesa[] = [];
  totalCuentaReal = 0;
  grupoActivo: ConsumoGrupoMeta = { ...CONSUMO_GRUPO_VACIO };
  menuBarra: Producto[] = [];

  /** Español: alertas de inventario | English: low-stock alerts for POS banner. */
  alertasBajoStock: ProductoAlertaStock[] = [];
  panelAlertasExpandido = false;

  facturaParaImprimir: unknown = null;
  private subCatalogo?: Subscription;
  private subCuentaMesa?: Subscription;
  private intervaloCuentaMesa: ReturnType<typeof setInterval> | null = null;
  /** Evita que el polling pise una mutación POST en curso. */
  private mutacionCuentaEnCurso = false;
  cargandoEliminarSubcuenta = false;
  cargandoDesunion = false;

  // Español: detección manual tras unir mesas | English: manual CD after merge
  private readonly cdr = inject(ChangeDetectorRef);



  constructor(
    private mesaSrv: MesaService,
    public inventarioService: InventarioService,
    private toastNotification: ToastNotificationService,
    private authSrv: AuthService,
    private cajonSrv: CajonService,
  ) { }

  get enModoUnir(): boolean {
    return this.modoMapa === 'unir';
  }

  get cantidadSeleccionadas(): number {
    return this.mesasSeleccionadasUnion.size;
  }

  get puedeUnir(): boolean {
    return this.cantidadSeleccionadas >= 2 && this.mesaAnfitrionaId != null;
  }

  get mesasSeleccionadasLista(): Mesa[] {
    return this.mesas.filter((m) => this.mesasSeleccionadasUnion.has(m.id));
  }

  get mostrarBarraUnion(): boolean {
    return this.enModoUnir && this.cantidadSeleccionadas >= 1;
  }

  get esPestanaPrincipal(): boolean {
    return this.pestanaActiva === 'principal';
  }

  get totalPendienteMesa(): number {
    return this.consumoActual?.total_pendiente_mesa ?? this.totalCuentaReal;
  }

  get pedidoVistaActivo(): PedidoConsumoMesa {
    if (!this.consumoActual) {
      return { total: 0, articulos: [] };
    }
    if (this.esPestanaPrincipal) {
      return this.consumoActual.pedido;
    }
    const sub = this.consumoActual.subcuentas.find((s) => s.id === this.pestanaActiva);
    return sub ?? { total: 0, articulos: [] };
  }

  get tituloPestanaActiva(): string {
    if (this.esPestanaPrincipal) {
      return 'Cuenta principal';
    }
    const sub = this.consumoActual?.subcuentas.find((s) => s.id === this.pestanaActiva);
    return sub?.etiqueta?.trim() || `Subcuenta #${this.pestanaActiva}`;
  }

  get puedeEditarComanda(): boolean {
    return this.esPestanaPrincipal && !this.modoDividir;
  }

  get puedeUsarModoDividir(): boolean {
    return (
      this.esPestanaPrincipal &&
      (this.consumoActual?.pedido.articulos?.length ?? 0) > 0
    );
  }

  get puedeCrearSubcuenta(): boolean {
    return (
      this.modoDividir &&
      this.lineasSeleccionadasDividir.size > 0 &&
      this.etiquetaNuevaSubcuenta.trim().length > 0 &&
      !this.cargandoSeparacion
    );
  }

  /**
   * Fase 1 (v2) — ¿Hay subcuentas pendientes asociadas a la cuenta principal?
   * Si es así, NO se permite pagar la cuenta principal.
   */
  get tieneSubcuentasPendientes(): boolean {
    return (this.consumoActual?.subcuentas?.length ?? 0) > 0;
  }

  /**
   * Fase 1 (v2) — ¿se permite pagar la cuenta activa actual?
   * - Subcuentas → siempre permitido.
   * - Cuenta principal → solo si NO hay subcuentas pendientes.
   */
  get puedePagarCuentaActiva(): boolean {
    if (!this.esPestanaPrincipal) return true;
    return !this.tieneSubcuentasPendientes;
  }

  get hayAlertasBajoStock(): boolean {
    return this.alertasBajoStock.length > 0;
  }

  get cantidadAlertasBajoStock(): number {
    return this.alertasBajoStock.length;
  }



  /** Fase 2 — UX: Alterna visibilidad del total de la cuenta activa. */
  toggleTotalVisibilidad(): void {
    this.totalVisible = !this.totalVisible;
    this.gestionarTimeoutTotalVisible();
  }

  /**
   * Fase 2 — UX: Gestiona el timeout de auto-ocultación del total.
   * Si se reveló, programa ocultación a los 10s.
   * Si se ocultó, limpia el timeout pendiente.
   */
  private gestionarTimeoutTotalVisible(): void {
    if (this.totalVisibleTimeout !== null) {
      clearTimeout(this.totalVisibleTimeout);
      this.totalVisibleTimeout = null;
    }
    if (this.totalVisible) {
      this.totalVisibleTimeout = setTimeout(() => {
        this.totalVisible = false;
        this.totalVisibleTimeout = null;
      }, 10000);
    }
  }

  /**
   * Fase 2 — UX: Oculta el total automáticamente al perder foco (cambio de pestaña/ventana).
   */
  @HostListener('document:visibilitychange')
  @HostListener('window:blur')
  onVisibilityChange(): void {
    if (document.hidden && this.totalVisible) {
      this.totalVisible = false;
      this.gestionarTimeoutTotalVisible();
    }
  }

  /**
   * Fase 2 — UX: Retorna el total formateado o censurado (****)
   * según el estado de totalVisible.
   */
  totalFormateado(valor: number): string {
    if (this.totalVisible) {
      return '$' + Math.round(valor).toLocaleString('es-CO');
    }
    return '••••';
  }

  ngOnInit(): void {
    this.cargarMesas();
    this.cargarMenuBarra();
    this.cargarAlertasBajoStock();
    this.subCatalogo = this.inventarioService.productosChanged$.subscribe(() => {
      this.sincronizarMenuBarra();
      this.cargarAlertasBajoStock();
    });
  }



  ngOnDestroy(): void {
    this.subCatalogo?.unsubscribe();
    this.subCuentaMesa?.unsubscribe();
    this.detenerPollingCuentaMesa();
    if (this.totalVisibleTimeout !== null) {
      clearTimeout(this.totalVisibleTimeout);
      this.totalVisibleTimeout = null;
    }
  }

  private aplicarConsumoEnVista(res: RespuestaConsumoMesa): void {
    this.consumoActual = res;
    this.grupoActivo = {
      grupo_mesa_id: res.grupo_mesa_id ?? null,
      mesa_anfitriona_id: res.mesa_anfitriona_id ?? null,
      mesas_del_grupo: res.mesas_del_grupo ?? [],
      numeros_mesas_grupo: res.numeros_mesas_grupo ?? [],
      es_grupo_activo: res.es_grupo_activo ?? false,
    };
    if (!this.esPestanaPrincipal) {
      const existe = res.subcuentas.some((s) => s.id === this.pestanaActiva);
      if (!existe) {
        this.pestanaActiva = 'principal';
      }
    }
    this.actualizarVistaPestanaActiva();
  }

  private actualizarVistaPestanaActiva(): void {
    const pedido = this.pedidoVistaActivo;
    this.productosReales = pedido.articulos ?? [];
    this.totalCuentaReal = pedido.total ?? 0;
  }

  private reiniciarEstadoModalConsumo(): void {
    this.pestanaActiva = 'principal';
    this.modoDividir = false;
    this.lineasSeleccionadasDividir.clear();
    this.etiquetaNuevaSubcuenta = '';
    this.errorSeparacion = null;
    this.cargandoSeparacion = false;
    this.consumoActual = null;
  }

  seleccionarPestana(pestana: PestanaConsumoMesa): void {
    this.pestanaActiva = pestana;
    this.cancelarModoDividir();
    this.actualizarVistaPestanaActiva();
    this.totalVisible = false;
    this.gestionarTimeoutTotalVisible();
  }

  activarModoDividir(): void {
    if (!this.puedeUsarModoDividir) {
      return;
    }
    this.modoDividir = true;
    this.lineasSeleccionadasDividir.clear();
    this.errorSeparacion = null;
  }

  cancelarModoDividir(): void {
    this.modoDividir = false;
    this.lineasSeleccionadasDividir.clear();
    this.errorSeparacion = null;
  }

  toggleLineaDividir(lineaId: string | undefined): void {
    if (!lineaId || !this.modoDividir) {
      return;
    }
    if (this.lineasSeleccionadasDividir.has(lineaId)) {
      this.lineasSeleccionadasDividir.delete(lineaId);
    } else {
      this.lineasSeleccionadasDividir.add(lineaId);
    }
    this.errorSeparacion = null;
  }

  lineaSeleccionadaDividir(lineaId: string | undefined): boolean {
    return !!lineaId && this.lineasSeleccionadasDividir.has(lineaId);
  }

  ejecutarCrearSubcuenta(): void {
    if (!this.mesaSeleccionada || !this.puedeCrearSubcuenta) {
      return;
    }

    const mesaId = this.mesaSeleccionada.id;
    const lineas = Array.from(this.lineasSeleccionadasDividir).map((linea_id) => ({ linea_id }));

    this.cargandoSeparacion = true;
    this.errorSeparacion = null;
    this.mutacionCuentaEnCurso = true;

    this.mesaSrv.separarCuentaApi(mesaId, this.etiquetaNuevaSubcuenta.trim(), lineas).subscribe({
      next: (res) => {
        this.mesaSrv.sincronizarSeparacionEnCache(mesaId, res);
        this.aplicarConsumoEnVista({
          mesa_id: mesaId,
          tiene_consumo: true,
          pedido: res.pedido_padre,
          subcuentas: res.subcuentas,
          tiene_subcuentas: res.tiene_subcuentas,
          total_pendiente_mesa: res.total_pendiente_mesa,
          ...this.grupoActivo,
        });
        if (res.subcuenta?.id != null) {
          this.pestanaActiva = res.subcuenta.id;
          this.actualizarVistaPestanaActiva();
        }
        this.cancelarModoDividir();
        this.etiquetaNuevaSubcuenta = '';
        this.cargandoSeparacion = false;
        this.mutacionCuentaEnCurso = false;
      },
      error: (err) => {
        this.cargandoSeparacion = false;
        this.mutacionCuentaEnCurso = false;
        this.errorSeparacion = err?.error?.message ?? 'No se pudo crear la subcuenta';
      },
    });
  }

  urlFondoCatalogo(prod: Producto): string {
    const url = this.inventarioService.resolverUrlImagen(prod.imagenUrl);
    if (!url || url.includes('seasons-logo2.png')) {
      return 'none';
    }
    const segura = url.replace(/"/g, '%22');
    return `url("${segura}")`;
  }

  cargarMesas(opciones?: { mostrarSpinner?: boolean }): void {
    const mostrarSpinner = opciones?.mostrarSpinner !== false;
    if (mostrarSpinner) {
      this.cargando = true;
    }
    this.mesaSrv.obtenerMesas().subscribe({
      next: (data) => {
        this.mesas = data;
        this.cargando = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error mesas:', err);
        this.cargando = false;
        this.cdr.detectChanges();
      },
    });
  }

  sincronizarMenuBarra(): void {
    const productos = this.inventarioService.obtenerCatalogoBarraDesdeCache();
    this.menuBarra = productos.map((p) => ({
      ...p,
      precio: p.precioVenta || 0,
    })) as Producto[];
  }

  cargarMenuBarra(): void {
    if (this.inventarioService.tieneProductosEnCache()) {
      this.sincronizarMenuBarra();
      return;
    }
    this.inventarioService.obtenerProductosParaBarra().subscribe({
      next: () => this.sincronizarMenuBarra(),
      error: () => {
        this.menuBarra = [];
      },
    });
  }

  /** Consulta GET /productos/bajo-stock (JWT vía interceptor). */
  cargarAlertasBajoStock(): void {
    this.inventarioService.obtenerProductosBajoStock().subscribe({
      next: (lista) => {
        this.alertasBajoStock = lista;
        // Español: toast proactivo al cargar POS | English: proactive toast on POS load
        this.toastNotification.mostrarAlertaBajoStock(lista);
        if (!lista.length) {
          this.panelAlertasExpandido = false;
        }
      },
    });
  }

  alternarPanelAlertas(): void {
    this.panelAlertasExpandido = !this.panelAlertasExpandido;
  }

  /** Español: bloqueo en catálogo | English: disable catalog add when out of stock. */
  productoNoDisponible(prod: Producto): boolean {
    return prod.agotado === true;
  }

  activarModoUnir(): void {
    this.cerrarModal();
    this.modoMapa = 'unir';
    this.limpiarSeleccionUnion();
    this.errorUnion = null;
  }

  cancelarModoUnir(): void {
    this.modoMapa = 'normal';
    this.limpiarSeleccionUnion();
    this.errorUnion = null;
  }

  private limpiarSeleccionUnion(): void {
    this.mesasSeleccionadasUnion.clear();
    this.ordenSeleccionUnion = [];
    this.mesaAnfitrionaId = null;
  }

  mesaEsSeleccionableUnion(m: Mesa): boolean {
    return m.estado === 'OCUPADA';
  }

  clasesMesaGrid(m: Mesa): Record<string, boolean> {
    return {
      libre: m.estado === 'LIBRE',
      ocupada: m.estado === 'OCUPADA',
      'grupo-activo': !!m.grupo_mesa_id,
      'seleccionada-union': this.enModoUnir && this.mesasSeleccionadasUnion.has(m.id),
      'anfitriona-union': this.enModoUnir && this.mesaAnfitrionaId === m.id,
      'no-seleccionable-union':
        this.enModoUnir && !this.mesaEsSeleccionableUnion(m) && !this.mesasSeleccionadasUnion.has(m.id),
    };
  }

  toggleSeleccionUnion(m: Mesa): void {
    if (!this.mesaEsSeleccionableUnion(m) && !this.mesasSeleccionadasUnion.has(m.id)) {
      return;
    }

    if (this.mesasSeleccionadasUnion.has(m.id)) {
      this.mesasSeleccionadasUnion.delete(m.id);
      this.ordenSeleccionUnion = this.ordenSeleccionUnion.filter((id) => id !== m.id);
      if (this.mesaAnfitrionaId === m.id) {
        this.mesaAnfitrionaId = this.ordenSeleccionUnion[0] ?? null;
      }
    } else {
      this.mesasSeleccionadasUnion.add(m.id);
      this.ordenSeleccionUnion.push(m.id);
      if (this.mesaAnfitrionaId == null) {
        this.mesaAnfitrionaId = m.id;
      }
    }
    this.errorUnion = null;
  }

  seleccionarAnfitriona(mesaId: number): void {
    if (this.mesasSeleccionadasUnion.has(mesaId)) {
      this.mesaAnfitrionaId = mesaId;
    }
  }

  numeroMesaPorId(mesaId: number): number {
    return this.mesas.find((m) => m.id === mesaId)?.numero_mesa ?? mesaId;
  }

  ejecutarUnionMesas(): void {
    if (!this.puedeUnir || this.cargandoUnion || this.mesaAnfitrionaId == null) return;

    const mesaIds = [...this.ordenSeleccionUnion];
    this.cargandoUnion = true;
    this.errorUnion = null;
    this.cdr.detectChanges();

    this.mesaSrv.unirMesasApi(mesaIds, this.mesaAnfitrionaId).pipe(
      finalize(() => {
        this.cargandoUnion = false;
        this.cdr.detectChanges();
      }),
    ).subscribe({
      next: (res) => {
        try {
          this.mesaSrv.sincronizarUnionEnCache(res, mesaIds);
        } catch (syncErr) {
          console.error('Error al sincronizar unión en caché:', syncErr);
        }
        this.cancelarModoUnir();
        // Español: recarga mapa sin spinner global | English: refresh map without full-page spinner
        this.cargarMesas({ mostrarSpinner: false });
        this.toastNotification.mostrar({
          titulo: 'Mesas unidas',
          subtitulo: 'Tables merged successfully',
          tipo: 'info',
        });
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.errorUnion = err?.error?.message ?? 'No se pudieron unir las mesas';
        this.cdr.detectChanges();
      },
    });
  }

  onMesaClick(m: Mesa): void {
    if (this.enModoUnir) {
      this.toggleSeleccionUnion(m);
      return;
    }

    this.mesaSeleccionada = m;
    this.reiniciarEstadoModalConsumo();
    this.consumoActual = crearConsumoVacio(m.id);
    this.totalVisible = false;
    this.gestionarTimeoutTotalVisible();
    this.mostrarModal = true;
    this.cargarCuentaDeMesa(m.id);
    this.iniciarPollingCuentaMesa();
  }

  cargarCuentaDeMesa(id: number, forzar = false): void {
    if (this.mutacionCuentaEnCurso && !forzar) {
      return;
    }

    this.subCuentaMesa?.unsubscribe();
    this.subCuentaMesa = this.mesaSrv.obtenerConsumoMesa(id).subscribe({
      next: (res) => {
        this.mesaSrv.sincronizarConsumoCompleto(id, res);
        this.aplicarConsumoEnVista(res);
      },
      error: () => {
        this.mesaSrv.obtenerConsumoLocal(id).subscribe({
          next: (resLocal) => this.aplicarConsumoEnVista(resLocal),
          error: () => {
            this.consumoActual = crearConsumoVacio(id);
            this.productosReales = [];
            this.totalCuentaReal = 0;
            this.grupoActivo = { ...CONSUMO_GRUPO_VACIO };
          },
        });
      },
    });
  }

  private iniciarPollingCuentaMesa(): void {
    this.detenerPollingCuentaMesa();
    this.intervaloCuentaMesa = setInterval(() => {
      if (this.mostrarModal && this.mesaSeleccionada && !this.mutacionCuentaEnCurso) {
        this.cargarCuentaDeMesa(this.mesaSeleccionada.id);
      }
    }, 3000);
  }

  private detenerPollingCuentaMesa(): void {
    if (this.intervaloCuentaMesa !== null) {
      clearInterval(this.intervaloCuentaMesa);
      this.intervaloCuentaMesa = null;
    }
  }

  inyectarTrago(prod: Producto & { precio?: number; precio_base?: number }): void {
    if (!this.mesaSeleccionada || this.mutacionCuentaEnCurso || !this.puedeEditarComanda) return;

    const mesaId = this.mesaSeleccionada.id;
    const precioExtraido =
      parseFloat(String(prod.precio)) ||
      parseFloat(String(prod.precio_base)) ||
      prod.precioVenta ||
      0;
    const payload = {
      producto_id: prod.id,
      nombre: prod.nombre,
      precio: precioExtraido,
      cantidad: 1,
    };

    this.mutacionCuentaEnCurso = true;
    this.mesaSrv.agregarProductoAMesa(mesaId, payload).subscribe({
      next: (res) => {
        const resp = res as { pedido?: RespuestaConsumoMesa['pedido'] };
        if (resp?.pedido) {
          this.mesaSrv.sincronizarPedidoDesdeRespuesta(mesaId, {
            mesa_id: mesaId,
            tiene_consumo: true,
            pedido: resp.pedido,
            ...this.grupoActivo,
          });
        }
        this.cargarCuentaDeMesa(mesaId, true);
        this.mutacionCuentaEnCurso = false;
      },
      error: (err) => {
        console.error('Error al agregar producto a la mesa:', err);
        if (err?.status === 404) {
          alert('Abre la comanda de la mesa antes de agregar productos.');
        }
        this.mesaSrv.agregarProductoLocal(mesaId, payload);
        this.mesaSrv.obtenerConsumoLocal(mesaId).subscribe((local) => this.aplicarConsumoEnVista(local));
        this.mutacionCuentaEnCurso = false;
      },
    });
  }

  cambiarCantidadTrago(lineaId: string | undefined, operacion: 'sumar' | 'restar'): void {
    if (!lineaId || !this.mesaSeleccionada || this.mutacionCuentaEnCurso || !this.puedeEditarComanda) {
      return;
    }
    const mesaId = this.mesaSeleccionada.id;

    this.mutacionCuentaEnCurso = true;
    this.mesaSrv.modificarCantidadMesa(mesaId, lineaId, operacion).subscribe({
      next: (res) => {
        this.mesaSrv.sincronizarPedidoDesdeRespuesta(mesaId, res);
        this.cargarCuentaDeMesa(mesaId, true);
        this.mutacionCuentaEnCurso = false;
      },
      error: () => {
        this.aplicarCantidadLocal(mesaId, lineaId, operacion);
        this.mutacionCuentaEnCurso = false;
      },
    });
  }

  private aplicarCantidadLocal(
    mesaId: number,
    lineaId: string,
    operacion: 'sumar' | 'restar',
  ): void {
    const key = `mesa_consumo_${mesaId}`;
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const consumo = JSON.parse(raw) as RespuestaConsumoMesa;
    const prod = consumo.pedido.articulos.find((p) => p.linea_id === lineaId);
    if (!prod) return;
    if (operacion === 'sumar') prod.cantidad++;
    else prod.cantidad = Math.max(0, prod.cantidad - 1);
    consumo.pedido.articulos = consumo.pedido.articulos.filter((p) => p.cantidad > 0);
    consumo.pedido.total = consumo.pedido.articulos.reduce(
      (sum, p) => sum + p.precio * p.cantidad,
      0,
    );
    localStorage.setItem(key, JSON.stringify(consumo));
    this.aplicarConsumoEnVista(consumo);
  }

  cambiarPrecioTrago(lineaId: string | undefined, precioActual: number): void {
    if (!lineaId || !this.mesaSeleccionada) {
      return;
    }

    // Fase 1 — PIN de seguridad: pedir código antes de editar precio
    const pin = prompt('Ingrese PIN de seguridad de 4 dígitos:');
    if (pin === null) return;  // usuario canceló

    if (!this.authSrv.verificarPin(pin || '')) {
      this.toastNotification.mostrar({
        titulo: 'Acceso Denegado',
        subtitulo: 'PIN incorrecto. No autorizado para modificar precios.',
        tipo: 'warning',
      });
      return;
    }

    const nuevoPrecioStr = prompt(`Digite el nuevo precio:`, precioActual.toString());
    if (nuevoPrecioStr === null || isNaN(parseFloat(nuevoPrecioStr))) {
      return;
    }

    const nuevoPrecio = parseFloat(nuevoPrecioStr);
    const mesaId = this.mesaSeleccionada.id;

    // Enviar PIN al backend para validación secundaria (defensa en profundidad)
    this.mesaSrv.modificarPrecioMesa(mesaId, lineaId, nuevoPrecio, pin).subscribe({
      next: () => {
        this.toastNotification.mostrar({
          titulo: 'Precio actualizado',
          subtitulo: 'El precio se modificó correctamente.',
          tipo: 'info',
        });
        this.cargarCuentaDeMesa(mesaId, true);
      },
      error: (err) => {
        const msg = err?.error?.message ?? 'Error al modificar el precio';
        this.toastNotification.mostrar({
          titulo: 'Error',
          subtitulo: msg,
          tipo: 'warning',
        });
      },
    });
  }

  abrirComandaMesa(): void {
    if (!this.mesaSeleccionada) return;
    this.cargandoAccionMesa = true;
    this.mesaSrv.actualizarEstado(this.mesaSeleccionada.id, 'OCUPADA').subscribe({
      next: () => {
        if (this.mesaSeleccionada) {
          this.mesaSeleccionada.estado = 'OCUPADA';
          this.cargarCuentaDeMesa(this.mesaSeleccionada.id, true);
        }
        this.cargandoAccionMesa = false;
      },
      error: () => {
        this.cargandoAccionMesa = false;
      },
    });
  }

  abrirPagoEfectivo(): void {
    if (!this.mesaSeleccionada || this.totalCuentaReal <= 0) {
      alert('No hay consumo para cobrar en esta mesa.');
      return;
    }
    if (!this.puedePagarCuentaActiva) {
      alert('No se puede cerrar la cuenta principal mientras existan subcuentas pendientes');
      return;
    }
    this.mostrarModalPago = true;
  }

  cerrarModalPago(): void {
    this.mostrarModalPago = false;
  }

  confirmarPagoEfectivo(_detalle: ConfirmacionPagoEfectivo): void {
    this.mostrarModalPago = false;
    this.cobrarYFacturarMesa('Efectivo');
  }

  private limpiarCacheConsumoActual(): void {
    if (this.grupoActivo.es_grupo_activo && this.grupoActivo.mesas_del_grupo.length > 0) {
      for (const mesaId of this.grupoActivo.mesas_del_grupo) {
        localStorage.removeItem(`mesa_consumo_${mesaId}`);
      }
      return;
    }
    if (this.mesaSeleccionada) {
      localStorage.removeItem(`mesa_consumo_${this.mesaSeleccionada.id}`);
    }
  }

  private finalizarFacturacionExitosa(): void {
    this.limpiarCacheConsumoActual();
    this.cargandoAccionMesa = false;
    this.cerrarModal();
    this.cargarMesas();
  }

  private opcionesFacturaActiva(): { pedidoId?: number; pedidoSnapshot?: PedidoConsumoMesa } {
    const snapshot = this.pedidoVistaActivo;
    if (this.esPestanaPrincipal) {
      return { pedidoSnapshot: snapshot };
    }
    return {
      pedidoId: this.pestanaActiva as number,
      pedidoSnapshot: snapshot,
    };
  }

  cobrarYFacturarMesa(metodoPago: string): void {
    if (!this.mesaSeleccionada) return;
    if (this.totalCuentaReal <= 0) {
      alert('No hay consumo para cobrar en esta cuenta.');
      return;
    }

    const mesaId = this.mesaSeleccionada.id;
    const snapshot = { ...this.pedidoVistaActivo };
    this.cargandoAccionMesa = true;
    this.mutacionCuentaEnCurso = true;

    this.mesaSrv.facturarMesa(mesaId, metodoPago, this.opcionesFacturaActiva()).subscribe({
      next: (resp: RespuestaFacturaMesa) => {
        this.imprimirFactura({
          pedido: { articulos: snapshot.articulos ?? [], total: snapshot.total ?? 0 },
        });

        if (resp.mesa_estado === 'LIBRE') {
          this.mutacionCuentaEnCurso = false;
          this.finalizarFacturacionExitosa();
          return;
        }

        this.refrescarConsumoTrasFacturaParcial(mesaId);
      },
      error: (err) => {
        console.error('Error crítico en facturación:', err);
        this.cargandoAccionMesa = false;
        this.mutacionCuentaEnCurso = false;
        alert(err?.error?.message ?? 'No se pudo completar el pago. Verifique conexión.');
      },
    });
  }

  /**
   * Tras cobrar una subcuenta: recarga GET /consumo y solo entonces vuelve a la pestaña principal.
   * Español: evita flash de cuenta principal vacía | English: avoid empty parent flash after partial pay
   */
  private refrescarConsumoTrasFacturaParcial(mesaId: number): void {
    this.subCuentaMesa?.unsubscribe();
    this.subCuentaMesa = this.mesaSrv.obtenerConsumoMesa(mesaId).subscribe({
      next: (res) => {
        this.mesaSrv.sincronizarConsumoCompleto(mesaId, res);
        this.pestanaActiva = 'principal';
        this.aplicarConsumoEnVista(res);
        this.cargandoAccionMesa = false;
        this.mutacionCuentaEnCurso = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.cargandoAccionMesa = false;
        this.mutacionCuentaEnCurso = false;
        alert('Pago registrado, pero no se pudo refrescar la comanda. Reabra la mesa.');
      },
    });
  }

  imprimirFactura(datosFactura: { pedido: { articulos: ArticuloLineaMesa[]; total: number } }): void {
    // Abrir cajón automáticamente al imprimir factura
    this.cajonSrv.abrirCajon().subscribe({
      error: (err) => console.error('Error al abrir cajón automático:', err),
    });

    try {
      if (!datosFactura?.pedido) {
        console.error('Datos de factura inválidos:', datosFactura);
        alert('No hay datos suficientes para imprimir la factura.');
        return;
      }

      const total = Number(datosFactura.pedido.total) || 0;
      const fmt = (n: number) => Math.round(n).toLocaleString('es-CO');
      const articulos = datosFactura.pedido.articulos ?? [];
      const ventanaImpresion = window.open('', '_blank', 'width=300,height=500');
      if (!ventanaImpresion) {
        alert('Por favor, permite las ventanas emergentes.');
        return;
      }
      ventanaImpresion.document.write(`
      <html>
        <head><title>Ticket Seasons Club</title></head>
        <style>
          body { font-family: 'Courier New', monospace; width: 280px; padding: 10px; font-size: 13px; }
          .header { text-align: center; }
          table { width: 100%; border-collapse: collapse; }
          .row { display: flex; justify-content: space-between; margin: 2px 0; }
          .right { text-align: right; }
          .total-section { border-top: 1px dashed black; border-bottom: 1px dashed black; padding: 5px 0; margin-top: 8px; }
          .total-final { font-weight: bold; margin-top: 4px; }
        </style>
        <body>
          <div class="header"><h2>SEASONS CLUB</h2><p>Factura de venta</p></div>
          <table>
            ${articulos.map((p) => `
              <tr>
                <td>${p.cantidad} x ${p.nombre}</td>
                <td class="right">$${fmt(p.precio * p.cantidad)}</td>
              </tr>
            `).join('')}
          </table>
          <div class="total-section">
            <div class="row total-final"><span>TOTAL:</span><span>$${fmt(total)}</span></div>
          </div>
          <script>setTimeout(() => { window.print(); window.close(); }, 500);</script>
        </body>
      </html>
    `);
      ventanaImpresion.document.close();
    } catch (err) {
      console.error('Error al imprimir factura:', err);
      alert('Ocurrió un error al generar el ticket de impresión.');
    }
  }

  mostrarOrigenLinea(p: ArticuloLineaMesa): boolean {
    return (
      this.grupoActivo.es_grupo_activo &&
      p.mesa_origen_numero != null &&
      p.mesa_origen_numero !== this.mesaSeleccionada?.numero_mesa
    );
  }

  /**
   * Abre el cajón monedero (registradora) vía el backend.
   */
  abrirRegistradora(): void {
    this.cajonSrv.abrirCajon().subscribe({
      next: () => {
        this.toastNotification.mostrar({
          titulo: 'Cajón abierto',
          subtitulo: 'Registradora lista para operar',
          tipo: 'info',
        });
      },
      error: (err) => {
        console.error('Error al abrir cajón:', err);
        this.toastNotification.mostrar({
          titulo: 'Error',
          subtitulo: 'No se pudo abrir el cajón monedero',
          tipo: 'warning',
        });
      },
    });
  }

  cerrarModal(): void {
    this.detenerPollingCuentaMesa();
    this.subCuentaMesa?.unsubscribe();
    this.mutacionCuentaEnCurso = false;
    this.mostrarModal = false;
    this.mesaSeleccionada = null;
    this.grupoActivo = { ...CONSUMO_GRUPO_VACIO };
    this.reiniciarEstadoModalConsumo();
    this.totalVisible = false;
    if (this.totalVisibleTimeout !== null) {
      clearTimeout(this.totalVisibleTimeout);
      this.totalVisibleTimeout = null;
    }
  }
  /**
   * Revierte la unión de mesas activas: separa items, reabre mesas hijas y cierra el grupo.
   */
  ejecutarDesunion(): void {
    if (!this.mesaSeleccionada || this.cargandoDesunion) return;

    const grupoMesaId =
      this.mesaSeleccionada.grupo_mesa_id ??
      this.grupoActivo.grupo_mesa_id ??
      null;

    if (!grupoMesaId) {
      this.toastNotification.mostrar({
        titulo: 'Sin grupo activo',
        subtitulo: 'Esta mesa no pertenece a un grupo.',
        tipo: 'warning',
      });
      return;
    }

    if (!confirm(`¿Separar las mesas de este grupo? Los productos volverán a su mesa de origen.`)) {
      return;
    }

    this.cargandoDesunion = true;
    this.mesaSrv.desunirMesasApi(grupoMesaId).subscribe({
      next: (res) => {
        this.cargandoDesunion = false;
        this.toastNotification.mostrar({
          titulo: 'Mesas separadas',
          subtitulo: res.message || 'Grupo desunido correctamente',
          tipo: 'info',
        });
        this.cerrarModal();
        this.cargarMesas();
      },
      error: (err) => {
        this.cargandoDesunion = false;
        const msg = err?.error?.message ?? 'No se pudieron separar las mesas';
        this.toastNotification.mostrar({
          titulo: 'Error',
          subtitulo: msg,
          tipo: 'warning',
        });
      },
    });
  }

  pagarMesaDirecto(): void {
    if (!this.mesaSeleccionada || this.totalCuentaReal <= 0) {
      this.toastNotification.mostrar({
        titulo: 'Sin consumo',
        subtitulo: 'No hay consumo para cobrar.',
        tipo: 'warning',
      });
      return;
    }

    // Fase 1 (v2) — No permitir pagar la cuenta principal si hay subcuentas pendientes
    if (!this.puedePagarCuentaActiva) {
      this.toastNotification.mostrar({
        titulo: 'Subcuentas pendientes',
        subtitulo: 'No se puede cerrar la cuenta principal mientras existan subcuentas pendientes',
        tipo: 'warning',
      });
      return;
    }

    if (!confirm(`¿Confirmar pago total de $${this.totalCuentaReal.toLocaleString()}?`)) {
      return;
    }

    const mesaId = this.mesaSeleccionada.id;
    const grupoMesaId =
      this.mesaSeleccionada.grupo_mesa_id ??
      this.grupoActivo.grupo_mesa_id ??
      null;
    const snapshot = {
      articulos: [...this.productosReales],
      total: this.totalCuentaReal,
    };
    this.cargandoAccionMesa = true;
    this.mutacionCuentaEnCurso = true;

    // Fase C: si hay grupo activo, pagar grupo consolidado;
    // si no, facturar el pedido de la pestaña activa (padre o subcuenta).
    if (grupoMesaId) {
      this.mesaSrv.facturarMesaDirecto(mesaId, grupoMesaId).subscribe({
        next: () => {
          this.toastNotification.mostrar({
            titulo: 'Pago procesado',
            subtitulo: 'Grupo cobrado y mesas liberadas',
            tipo: 'info',
          });
          this.imprimirFactura({ pedido: snapshot });
          this.limpiarCacheConsumoActual();
          this.cargandoAccionMesa = false;
          this.mutacionCuentaEnCurso = false;
          this.grupoActivo = { ...CONSUMO_GRUPO_VACIO };
          this.consumoActual = null;
          this.cerrarModal();
          this.cargarMesas();
        },
        error: (err) => {
          console.error('Error al pagar grupo:', err);
          this.cargandoAccionMesa = false;
          this.mutacionCuentaEnCurso = false;
          this.toastNotification.mostrar({
            titulo: 'Error al cobrar',
            subtitulo: err?.error?.message ?? 'No se pudo procesar el pago.',
            tipo: 'warning',
          });
        },
      });
      return;
    }

    // Mesa individual: usar facturarMesa con pedidoId de la pestaña activa
    const opciones = this.opcionesFacturaActiva();
    this.mesaSrv.facturarMesa(mesaId, 'Efectivo', opciones).subscribe({
      next: (resp) => {
        this.imprimirFactura({ pedido: snapshot });

        if (resp.mesa_estado === 'LIBRE') {
          this.toastNotification.mostrar({
            titulo: 'Pago procesado',
            subtitulo: 'Mesa liberada correctamente',
            tipo: 'info',
          });
          this.limpiarCacheConsumoActual();
          this.cargandoAccionMesa = false;
          this.mutacionCuentaEnCurso = false;
          this.cerrarModal();
          this.cargarMesas();
          return;
        }

        // Pago parcial: refrescar consumo y quedarse en la mesa
        this.toastNotification.mostrar({
          titulo: 'Pago registrado',
          subtitulo: 'Cuenta parcial cobrada',
          tipo: 'info',
        });
        this.refrescarConsumoTrasFacturaParcial(mesaId);
      },
      error: (err) => {
        console.error('Error al pagar directo:', err);
        this.cargandoAccionMesa = false;
        this.mutacionCuentaEnCurso = false;
        this.toastNotification.mostrar({
          titulo: 'Error al cobrar',
          subtitulo: err?.error?.message ?? 'No se pudo procesar el pago.',
          tipo: 'warning',
        });
      },
    });
  }
  /**
   * Fase 2 — UX: Elimina (cancela) una subcuenta pendiente y devuelve sus líneas al pedido padre.
   * Solo funciona si la subcuenta NO ha sido pagada.
   */
  eliminarSubcuenta(subcuentaId: number | undefined, event: Event): void {
    if (!subcuentaId || !this.mesaSeleccionada || this.cargandoEliminarSubcuenta) return;

    // Consejo de Cami: confirmación para evitar accidentes del mesero
    const sub = this.consumoActual?.subcuentas.find(s => s.id === subcuentaId);
    const etiqueta = sub?.etiqueta?.trim() || `Subcuenta #${subcuentaId}`;
    if (!confirm(`¿Estás seguro de eliminar "${etiqueta}"?

Sus líneas volverán a la cuenta principal. Esta acción no se puede deshacer si la subcuenta ya fue pagada.`)) {
      return;
    }

    event.stopPropagation();
    const mesaId = this.mesaSeleccionada.id;
    this.cargandoEliminarSubcuenta = true;
    this.mutacionCuentaEnCurso = true;

    this.mesaSrv.eliminarSubcuentaApi(mesaId, subcuentaId).subscribe({
      next: () => {
        this.cargandoEliminarSubcuenta = false;
        this.mutacionCuentaEnCurso = false;
        this.toastNotification.mostrar({
          titulo: 'Subcuenta eliminada',
          subtitulo: 'Las líneas volvieron a la cuenta principal.',
          tipo: 'info',
        });
        this.pestanaActiva = 'principal';
        this.cargarCuentaDeMesa(mesaId, true);
      },
      error: (err) => {
        this.cargandoEliminarSubcuenta = false;
        this.mutacionCuentaEnCurso = false;
        const msg = err?.error?.message ?? 'No se pudo eliminar la subcuenta';
        this.toastNotification.mostrar({
          titulo: 'Error',
          subtitulo: msg,
          tipo: 'warning',
        });
      },
    });
  }

  solicitarAccionSegura(accion: 'restar' | 'eliminar', lineaId: any) {
    const pin = prompt("Ingrese PIN de seguridad de 4 dígitos:");
    
    if (this.authSrv.verificarPin(pin || '')) {
      if (accion === 'restar') {
        this.cambiarCantidadTrago(lineaId, 'restar');
      }
    } else {
      this.toastNotification.mostrar({ 
        titulo: 'Acceso Denegado', 
        subtitulo: 'PIN incorrecto', 
        tipo: 'warning' 
      });
    }
  }
}
