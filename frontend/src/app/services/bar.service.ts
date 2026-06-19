import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { RespuestaComandasActivas } from '../models/bar.model';

@Injectable({ providedIn: 'root' })
export class BarService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/comandas-activas`;

  obtenerComandasActivas(): Observable<RespuestaComandasActivas> {
    return this.http.get<RespuestaComandasActivas>(this.apiUrl);
  }
}
