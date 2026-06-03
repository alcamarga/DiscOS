import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToastNotificationService } from '../../services/toast-notification.service';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './toast-container.component.html',
  styleUrl: './toast-container.component.scss',
})
export class ToastContainerComponent {
  // Español: servicio central de toasts | English: central toast service
  private readonly toastSrv = inject(ToastNotificationService);

  readonly toasts = this.toastSrv.toasts;

  cerrar(id: string): void {
    this.toastSrv.cerrar(id, true);
  }
}
