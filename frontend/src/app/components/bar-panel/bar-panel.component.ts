import { Component, OnInit, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BarService } from '../../services/bar.service';
import { ComandaActiva } from '../../models/bar.model';

@Component({
  selector: 'app-bar-panel',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './bar-panel.component.html',
  styleUrls: ['./bar-panel.component.scss'],
})
export class BarPanelComponent implements OnInit, OnDestroy {
  private readonly barSrv = inject(BarService);

  comandas: ComandaActiva[] = [];
  total = 0;
  cargando = true;
  error: string | null = null;

  /** Snapshot anterior para detectar nuevas comandas → alerta visual. */
  private snapshotIds = new Set<number>();
  /** IDs de comandas críticas que ya dispararon alerta sonora (evita spam cada 5s). */
  private criticasNotificadas = new Set<number>();
  alertaNuevaComanda = false;

  /** Timestamp de la última actualización. */
  ultimaActualizacion = '—';

  private pollingInterval: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    this.cargarComandas();
    this.iniciarPolling();
  }

  ngOnDestroy(): void {
    this.detenerPolling();
  }

  private cargarComandas(): void {
    this.barSrv.obtenerComandasActivas().subscribe({
      next: (res) => {
        const idsAnteriores = this.snapshotIds;
        this.comandas = res.comandas ?? [];
        this.total = res.total ?? 0;
        this.cargando = false;
        this.error = null;
        this.ultimaActualizacion = new Date().toLocaleTimeString('es-CO', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });

        // Detectar nuevas comandas para la alerta visual + sonora
        this.snapshotIds = new Set(this.comandas.map((c) => c.pedido_id));
        if (idsAnteriores.size > 0) {
          const nuevas = this.comandas.filter((c) => !idsAnteriores.has(c.pedido_id));
          if (nuevas.length > 0) {
            this.alertaNuevaComanda = true;
            this.reproducirBeep();
            setTimeout(() => (this.alertaNuevaComanda = false), 5000);
          }
        }

        // Alerta sonora para comandas que CRUZAN el umbral crítico (>30min) — solo una vez
        const idsCriticos = new Set(
          this.comandas.filter((c) => this.esCritica(c)).map((c) => c.pedido_id)
        );
        const nuevosCriticos = [...idsCriticos].filter((id) => !this.criticasNotificadas.has(id));
        if (nuevosCriticos.length > 0) {
          this.reproducirBeep();
          nuevosCriticos.forEach((id) => this.criticasNotificadas.add(id));
        }
      },
      error: (err) => {
        console.error('Error al cargar comandas activas:', err);
        this.error = 'No se pudieron cargar las comandas. Verifique conexión al servidor.';
        this.cargando = false;
      },
    });
  }

  private iniciarPolling(): void {
    this.detenerPolling();
    this.pollingInterval = setInterval(() => this.cargarComandas(), 5000);
  }

  private detenerPolling(): void {
    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
      this.pollingInterval = null;
    }
  }

  /** Forzar recarga manual. */
  recargar(): void {
    this.cargando = true;
    this.cargarComandas();
  }

  /** Estado visual: si la comanda tiene más de 15 minutos. */
  esDemorada(comanda: ComandaActiva): boolean {
    return comanda.tiempo_transcurrido > 900; // 15 min
  }

  /** Estado visual: si la comanda tiene más de 30 minutos (crítica). */
  esCritica(comanda: ComandaActiva): boolean {
    return comanda.tiempo_transcurrido > 1800; // 30 min
  }

  /** Número de mesas con comandas pendientes. */
  get mesasActivas(): number {
    return new Set(this.comandas.map((c) => c.numero_mesa)).size;
  }

  /** Total de ítems (suma de cantidades). */
  get totalItems(): number {
    return this.comandas.reduce((sum, c) => sum + c.cantidad_articulos, 0);
  }

  /** Total en dinero de todas las comandas pendientes. */
  get totalPendiente(): number {
    return this.comandas.reduce((sum, c) => sum + c.total, 0);
  }

  /**
   * Alerta sonora vía Web Audio API — no requiere archivos ni permisos.
   * Reproduce un beep corto para llamar la atención del bartender.
   */
  private reproducirBeep(): void {
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = 880; // Nota A5
      osc.type = 'sine';
      gain.gain.value = 0.15;    // Volumen bajo para no molestar
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.15); // 150ms
    } catch {
      // Silencio si el navegador no soporta Web Audio
    }
  }
}
