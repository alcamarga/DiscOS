import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { RespuestaAuditoria } from '../models/auditoria.model';

@Injectable({ providedIn: 'root' })
export class AuditoriaService {
  private http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/auditoria`;

  obtenerAuditoria(limite = 100, offset = 0): Observable<RespuestaAuditoria> {
    return this.http.get<RespuestaAuditoria>(
      `${this.apiUrl}?limite=${limite}&offset=${offset}`,
    );
  }
}
