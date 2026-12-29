import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { CompanyCapabilitiesService } from '../core/services/company-capabilities.service';
import { OrderSplitService } from './order-split.service';

describe('OrderSplitService.emitInvoiceForSplit — forma de pago al cobrar', () => {
  let service: OrderSplitService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: CompanyCapabilitiesService, useValue: { activeBusinessId: 'NEG-1', activePosTerminal: { name: 'TERM-1' } } }
      ]
    });
    service = TestBed.inject(OrderSplitService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const body = () => {
    const request = http.expectOne((r) => r.url.endsWith('.emit_invoice_for_split'));
    expect(request.request.method).toBe('POST');
    request.flush({ message: {} });
    return request.request.body;
  };

  it('con pagos los envía normalizados', () => {
    service.emitInvoiceForSplit('SPL-1', [
      { formas_de_pago: 'CASH', monto: 6 }, { formas_de_pago: 'TRANSFER', monto: 4.005, reference: ' 123 ' }
    ]).subscribe();
    expect(body()).toEqual({
      business: 'NEG-1', split_name: 'SPL-1', pos_terminal: 'TERM-1',
      payments: [
        { payment_method: 'CASH', payment_code: '', amount: 6, reference: '' },
        { payment_method: 'TRANSFER', payment_code: '', amount: 4.01, reference: '123' }
      ]
    });
  });

  it('sin pagos no manda la clave payments', () => {
    service.emitInvoiceForSplit('SPL-1').subscribe();
    expect(Object.keys(body())).not.toContain('payments');
    service.emitInvoiceForSplit('SPL-1', []).subscribe();
    expect(Object.keys(body())).not.toContain('payments');
  });
});
