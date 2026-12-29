import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { CompanyCapabilitiesService } from '../core/services/company-capabilities.service';
import { FrappeErrorService } from '../core/services/frappe-error.service';
import { REQUIRE_AUTH } from '../core/interceptor/auth-context';
import { OrdersService } from './orders.service';

describe('OrdersService.cancelOrder', () => {
  let service: OrdersService;
  let http: HttpTestingController;
  const capabilities: any = { activeBusinessId: 'NEG-1' };
  const url = (r: { url: string }) => r.url.endsWith('facturada_restaurante.api.frontend.set_order_status');

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        { provide: CompanyCapabilitiesService, useValue: capabilities },
        { provide: FrappeErrorService, useValue: {} },
      ],
    });
    service = TestBed.inject(OrdersService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('envía nombre, estado Cancelada, motivo, comentario recortado y negocio', () => {
    service.cancelOrder('ORD-1', 'other', '  se fue  ').subscribe();
    const request = http.expectOne(url);
    expect(request.request.method).toBe('POST');
    expect(request.request.context.get(REQUIRE_AUTH)).toBeTrue();
    expect(request.request.body).toEqual({ name: 'ORD-1', status: 'Cancelada', reason: 'other', comment: 'se fue', business: 'NEG-1' });
    request.flush({ message: {} });
  });

  it('no envía un comentario vacío', () => {
    for (const comment of [undefined, '', '   ']) {
      service.cancelOrder('ORD-1', undefined, comment).subscribe();
      const request = http.expectOne(url);
      // Lo que viaja: JSON descarta las claves sin valor.
      expect(JSON.parse(request.request.serializeBody() as string)).toEqual({ name: 'ORD-1', status: 'Cancelada', business: 'NEG-1' });
      request.flush({ message: {} });
    }
  });
});
