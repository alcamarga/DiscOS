import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { MesaService } from './mesa.service';
import { environment } from '../../environments/environment';

describe('MesaService', () => {
  let service: MesaService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(MesaService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  describe('modificarPrecioMesa', () => {
    const mesaId = 5;
    const lineaId = '550e8400-e29b-41d4-a716-446655440000';
    const nuevoPrecio = 25000;

    const pin = '1982';

    it('debe enviar POST con linea_id, nuevo_precio y pin al endpoint /precio', () => {
      service.modificarPrecioMesa(mesaId, lineaId, nuevoPrecio, pin).subscribe();

      const req = httpMock.expectOne(
        `${environment.apiUrl}/mesas/${mesaId}/precio`,
      );
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        linea_id: lineaId,
        nuevo_precio: nuevoPrecio,
        pin: pin,
      });
      req.flush({});
    });

    it('debe retornar un Observable con la respuesta del servidor', async () => {
      const mockResponse = { status: 'success', pedido: { total: nuevoPrecio } };

      const respuestaPromise = new Promise<unknown>((resolve) => {
        service.modificarPrecioMesa(mesaId, lineaId, nuevoPrecio, pin).subscribe(resolve);
      });

      const req = httpMock.expectOne(
        `${environment.apiUrl}/mesas/${mesaId}/precio`,
      );
      expect(req.request.body).toEqual({
        linea_id: lineaId,
        nuevo_precio: nuevoPrecio,
        pin: pin,
      });
      req.flush(mockResponse);

      const respuesta = await respuestaPromise;
      expect(respuesta).toEqual(mockResponse);
    });

    it('debe usar valores distintos correctamente', () => {
      const otroMesaId = 12;
      const otroLineaId = '660e8400-e29b-41d4-a716-446655440001';
      const otroPrecio = 18000;

      service
        .modificarPrecioMesa(otroMesaId, otroLineaId, otroPrecio, pin)
        .subscribe();

      const req = httpMock.expectOne((r) =>
        r.url.includes(`/mesas/${otroMesaId}/precio`),
      );
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        linea_id: otroLineaId,
        nuevo_precio: otroPrecio,
        pin: pin,
      });
      req.flush({});
    });

    it('debe fallar con error 500 del servidor', () => {
      const errorMsg = 'Error interno del servidor';
      const errorStatus = 500;

      const testPromise = new Promise<void>((resolve, reject) => {
        service.modificarPrecioMesa(mesaId, lineaId, nuevoPrecio, pin).subscribe({
          error: (err) => {
            expect(err.status).toBe(errorStatus);
            resolve();
          },
          complete: () => reject(new Error('Esperaba un error, no complete')),
        });
      });

      const req = httpMock.expectOne(
        `${environment.apiUrl}/mesas/${mesaId}/precio`,
      );
      req.flush({ message: errorMsg }, { status: 500, statusText: 'Error' });

      return testPromise;
    });
  });
});
