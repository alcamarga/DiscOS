import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ImpuestosService } from '../../services/impuestos.service';
import { ToastNotificationService } from '../../services/toast-notification.service';
import { Impuesto } from '../../models/impuesto.model';

@Component({
  selector: 'app-impuestos',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './impuestos.component.html',
  styleUrls: ['./impuestos.component.scss'],
})
export class ImpuestosComponent implements OnInit {
  private impuestosSrv = inject(ImpuestosService);
  private toast = inject(ToastNotificationService);

  impuestos: Impuesto[] = [];
  cargando = false;
  editando: Partial<Impuesto> | null = null;
  creando = false;
  guardando = false;

  // Formulario
  formNombre = '';
  formTasa = 0;
  formGlobal = true;
  formActivo = true;
  formCategorias = '';
  editId: number | null = null;

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.impuestosSrv.listar().subscribe({
      next: (res) => {
        this.impuestos = res.impuestos ?? [];
        this.cargando = false;
      },
      error: () => {
        this.cargando = false;
        this.toast.mostrar({ titulo: 'Error', subtitulo: 'No se pudieron cargar los impuestos', tipo: 'warning' });
      },
    });
  }

  iniciarCreacion(): void {
    this.creando = true;
    this.editId = null;
    this.formNombre = '';
    this.formTasa = 19;
    this.formGlobal = true;
    this.formActivo = true;
    this.formCategorias = '';
  }

  cancelarEdicion(): void {
    this.creando = false;
    this.editId = null;
    this.editando = null;
  }

  guardar(): void {
    const nombre = this.formNombre.trim();
    if (!nombre || this.formTasa <= 0) {
      this.toast.mostrar({ titulo: 'Validación', subtitulo: 'Nombre y tasa son obligatorios', tipo: 'warning' });
      return;
    }

    this.guardando = true;
    const data = {
      nombre,
      tasa: this.formTasa,
      global_flag: this.formGlobal,
      activo: this.formActivo,
      categorias: this.formGlobal ? [] : this.formCategorias.split(',').map((c) => c.trim()).filter(Boolean),
    };

    const request = this.editId
      ? this.impuestosSrv.actualizar(this.editId, data)
      : this.impuestosSrv.crear(data);

    request.subscribe({
      next: () => {
        this.guardando = false;
        this.cancelarEdicion();
        this.cargar();
        this.toast.mostrar({
          titulo: this.editId ? 'Impuesto actualizado' : 'Impuesto creado',
          subtitulo: nombre,
          tipo: 'info',
        });
      },
      error: (err) => {
        this.guardando = false;
        this.toast.mostrar({
          titulo: 'Error',
          subtitulo: err?.error?.error || 'No se pudo guardar',
          tipo: 'warning',
        });
      },
    });
  }

  iniciarEdicion(imp: Impuesto): void {
    this.editId = imp.id;
    this.creando = true;
    this.formNombre = imp.nombre;
    this.formTasa = imp.tasa;
    this.formGlobal = imp.global_flag;
    this.formActivo = imp.activo;
    this.formCategorias = (imp.categorias || []).join(', ');
  }

  eliminar(imp: Impuesto): void {
    if (!confirm(`¿Eliminar impuesto "${imp.nombre}"? Esta acción no se puede deshacer.`)) return;
    this.impuestosSrv.eliminar(imp.id).subscribe({
      next: () => {
        this.cargar();
        this.toast.mostrar({ titulo: 'Impuesto eliminado', subtitulo: imp.nombre, tipo: 'info' });
      },
      error: (err) => {
        this.toast.mostrar({
          titulo: 'Error',
          subtitulo: err?.error?.error || 'No se pudo eliminar',
          tipo: 'warning',
        });
      },
    });
  }

  get categoriasSugeridas(): string[] {
    return ['Licores', 'Cervezas', 'Cocteles', 'Botellas', 'Bebidas', 'Snacks', 'Insumos', 'General'];
  }
}
