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

  // Nueva función para validar acceso a usuarios con PIN
  validarAccesoUsuarios() {
    const pin = prompt("Por favor, ingrese el PIN de seguridad:");
    
    if (this.auth.verificarPin(pin || '')) {
      this.router.navigate(['/usuarios']);
      this.cerrar();
    } else {
      alert("Acceso denegado: PIN incorrecto.");
    }
  }

  cerrar() {
    this.close.emit();
  }
}