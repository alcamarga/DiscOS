import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Mesa, MesaService } from '../../services/mesa.service';
import { ImpresionReporteUtil } from '../../utils/impresion-reporte.util';
import { exportarVentasAExcel } from '../../utils/export-excel.util';

export interface VentaHistorial {
  id: number;
  mesa_id: number;
  numero_mesa: number;
  venta_id: number | null;
  total: number;
  subtotal: number;
  iva: number;
  metodo_pago: string;
  articulos: { nombre: string; cantidad: number; precio: number }[];
  fecha: string;
}

@Component({
  selector: 'app-historial-ventas',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './historial-ventas.component.html',
  styleUrls: ['./historial-ventas.component.scss']
})
export class HistorialVentasComponent implements OnInit {
  ventas: VentaHistorial[] = [];
  mesas: Mesa[] = [];
  mesaFiltro: number | null = null;
  cargando = false;
  error: string | null = null;
  ventaExpandidaId: number | null = null;

  // Paginación
  paginaActual = 1;
  totalRegistros = 0;
  limite = 50;
  cargandoPagina = false;

  constructor(private mesaService: MesaService) {}

  get totalPaginas(): number {
    return Math.max(1, Math.ceil(this.totalRegistros / this.limite));
  }

  get paginaInfo(): string {
    const inicio = ((this.paginaActual - 1) * this.limite) + 1;
    const fin = Math.min(this.paginaActual * this.limite, this.totalRegistros);
    if (this.totalRegistros === 0) return 'Sin registros';
    return `${inicio}–${fin} de ${this.totalRegistros}`;
  }

  ngOnInit(): void {
    this.cargarMesas();
    this.cargarHistorial();
  }

  cargarMesas(): void {
    this.mesaService.obtenerMesas().subscribe({
      next: (data) => { this.mesas = data; },
      error: (err) => console.error('Error al cargar mesas para filtro:', err)
    });
  }

  cargarHistorial(pagina?: number): void {
    if (pagina != null) this.paginaActual = pagina;

    this.cargando = true;
    this.cargandoPagina = true;
    this.error = null;
    const offset = (this.paginaActual - 1) * this.limite;

    this.mesaService.obtenerHistorialVentas(
      this.mesaFiltro ?? undefined,
      this.limite,
      offset,
    ).subscribe({
      next: (data) => {
        this.totalRegistros = data.total ?? 0;
        this.ventas = ((data.registros as VentaHistorial[]) ?? []).map((venta) => ({
          ...venta,
          articulos: venta.articulos ?? [],
        }));
        this.cargando = false;
        this.cargandoPagina = false;
      },
      error: (err) => {
        console.error('Error al cargar historial:', err);
        this.error = 'No se pudo cargar el historial de ventas.';
        this.ventas = [];
        this.totalRegistros = 0;
        this.cargando = false;
        this.cargandoPagina = false;
      }
    });
  }

  irPagina(pagina: number): void {
    if (pagina < 1 || pagina > this.totalPaginas || pagina === this.paginaActual) return;
    this.ventaExpandidaId = null;
    this.cargarHistorial(pagina);
  }

  onFiltroChange(): void {
    this.ventaExpandidaId = null;
    this.paginaActual = 1;
    this.cargarHistorial();
  }

  limpiarFiltro(): void {
    this.mesaFiltro = null;
    this.onFiltroChange();
  }

  toggleDetalle(ventaId: number): void {
    this.ventaExpandidaId = this.ventaExpandidaId === ventaId ? null : ventaId;
  }

  formatearFecha(fechaIso: string): string {
    if (!fechaIso) return '—';
    try {
      return new Date(fechaIso).toLocaleString('es-CO', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
      });
    } catch {
      return fechaIso;
    }
  }

  totalVentas(): number {
    return this.ventas.reduce((sum, v) => sum + (v.total || 0), 0);
  }

  exportarExcel(): void {
    if (!this.ventas.length) {
      alert('No hay ventas para exportar.');
      return;
    }
    try {
      exportarVentasAExcel(this.ventas, 'historial-ventas');
    } catch (err) {
      console.error('Error al exportar Excel:', err);
      alert('Ocurrió un error al generar el archivo Excel.');
    }
  }

  imprimirHistorial(): void {
    if (!this.ventas.length) {
      alert('No hay ventas para imprimir.');
      return;
    }
    ImpresionReporteUtil.imprimir('historial-ventas');
  }

  /** Navega a una página manejando el type casting desde string | number */
  irPaginaSegura(pagina: number | string): void {
    if (typeof pagina === 'number') {
      this.irPagina(pagina);
    }
  }

  /** Retorna array de páginas para el paginador (con ... para rangos grandes). */
  get paginasVisibles(): (number | string)[] {
    const total = this.totalPaginas;
    const actual = this.paginaActual;
    const resultado: (number | string)[] = [];
    const agregar = (n: number | string) => { if (resultado[resultado.length - 1] !== n) resultado.push(n); };

    agregar(1);
    if (actual > 3) agregar('...');
    for (let i = Math.max(2, actual - 1); i <= Math.min(total - 1, actual + 1); i++) {
      agregar(i);
    }
    if (actual < total - 2) agregar('...');
    if (total > 1) agregar(total);

    return resultado;
  }
}
