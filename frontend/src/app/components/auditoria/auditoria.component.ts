import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuditoriaService } from '../../services/auditoria.service';
import {
  RegistroAuditoria,
  RespuestaAuditoria,
  MAPA_ACCIONES,
} from '../../models/auditoria.model';
import { ImpresionReporteUtil } from '../../utils/impresion-reporte.util';

@Component({
  selector: 'app-auditoria',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './auditoria.component.html',
  styleUrls: ['./auditoria.component.scss'],
})
export class AuditoriaComponent implements OnInit {
  registros: RegistroAuditoria[] = [];
  total = 0;
  cargando = false;
  error: string | null = null;
  limite = 100;
  offset = 0;

  /** Filtro local de acción (no afecta al backend). */
  filtroAccion: string | null = null;

  constructor(private auditoriaService: AuditoriaService) {}

  ngOnInit(): void {
    this.cargarAuditoria();
  }

  get accionesDisponibles(): string[] {
    return Object.keys(MAPA_ACCIONES);
  }

  get registrosFiltrados(): RegistroAuditoria[] {
    if (!this.filtroAccion) return this.registros;
    return this.registros.filter((r) => r.accion === this.filtroAccion);
  }

  cargarAuditoria(): void {
    this.cargando = true;
    this.error = null;
    this.auditoriaService.obtenerAuditoria(this.limite, this.offset).subscribe({
      next: (res: RespuestaAuditoria) => {
        this.registros = res.registros ?? [];
        this.total = res.total ?? 0;
        this.cargando = false;
      },
      error: (err) => {
        console.error('Error al cargar auditoría:', err);
        this.error = 'No se pudo cargar el registro de auditoría.';
        this.registros = [];
        this.cargando = false;
      },
    });
  }

  limpiarFiltro(): void {
    this.filtroAccion = null;
  }

  /** Traduce código de acción a texto legible. */
  traducirAccion(accion: string): string {
    return MAPA_ACCIONES[accion] ?? accion;
  }

  /** Parsea detalle JSON a objeto o string plano. */
  parsearDetalle(detalle: string | null): string {
    if (!detalle) return '—';
    try {
      const obj = JSON.parse(detalle);
      if (typeof obj === 'object' && obj !== null) {
        return Object.entries(obj)
          .map(([k, v]) => `${k}: ${v}`)
          .join(' | ');
      }
      return String(obj);
    } catch {
      return detalle;
    }
  }

  formatearFecha(fechaIso: string | null): string {
    if (!fechaIso) return '—';
    try {
      return new Date(fechaIso).toLocaleString('es-CO', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    } catch {
      return fechaIso;
    }
  }

  imprimir(): void {
    if (!this.registros.length) {
      alert('No hay registros para imprimir.');
      return;
    }
    ImpresionReporteUtil.imprimir('auditoria');
  }
}
