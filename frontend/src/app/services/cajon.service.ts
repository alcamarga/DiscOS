import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class CajonService {
  private readonly apiUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  /**
   * Envía la señal de apertura del cajón monedero (registradora)
   * al backend, que ejecuta el comando ESC/POS en la impresora térmica.
   */
  abrirCajon(): Observable<{ status: string; message: string }> {
    return this.http.post<{ status: string; message: string }>(
      `${this.apiUrl}/abrir-cajon`,
      {}
    );
  }
}
