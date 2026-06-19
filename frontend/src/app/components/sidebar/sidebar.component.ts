import { Component, Input, Output, EventEmitter, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router } from '@angular/router'; // Añadido Router
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './sidebar.component.html',
  styleUrls: ['./sidebar.component.scss']
})
export class SidebarComponent {
  private auth = inject(AuthService);
  private router = inject(Router); // Inyectamos Router

  @Input() isOpen = false;
  @Output() close = new EventEmitter<void>();

  get esAdmin(): boolean {
    return this.auth.isAdmin();
  }

  // Validación con PIN para vistas sensibles
  validarAcceso(ruta: string, etiqueta: string) {
    const pin = prompt(`Ingrese PIN de seguridad para acceder a ${etiqueta}:`);
    if (this.auth.verificarPin(pin || '')) {
      this.router.navigate([ruta]);
      this.cerrar();
    } else {
      alert("Acceso denegado: PIN incorrecto.");
    }
  }

  // Reutiliza la validación genérica con PIN
  validarAccesoUsuarios() {
    this.validarAcceso('/usuarios', 'Usuarios');
  }

  cerrar() {
    this.close.emit();
  }
}