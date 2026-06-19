import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Impuesto, RespuestaImpuestos } from '../models/impuesto.model';

@Injectable({ providedIn: 'root' })
export class ImpuestosService {
  private http = inject(HttpClient);
  private apiUrl = `${environment.apiUrl}/impuestos`;

  listar(): Observable<RespuestaImpuestos> {
    return this.http.get<RespuestaImpuestos>(this.apiUrl);
  }

  crear(data: Partial<Impuesto>): Observable<any> {
    return this.http.post<any>(this.apiUrl, data);
  }

  actualizar(id: number, data: Partial<Impuesto>): Observable<any> {
    return this.http.put<any>(`${this.apiUrl}/${id}`, data);
  }

  eliminar(id: number): Observable<any> {
    return this.http.delete<any>(`${this.apiUrl}/${id}`);
  }
}
