import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';

import { CompanyCapabilitiesService } from '../core/services/company-capabilities.service';
import { ProductsService } from './products.service';

describe('ProductsService.getAll — catálogo completo y por página', () => {
  let service: ProductsService;
  let http: HttpTestingController;

  const rows = (from: number, count: number) =>
    Array.from({ length: count }, (_, i) => ({ name: `P-${from + i}`, item_name: `Producto ${from + i}`, standard_rate: 1 }));
  const next = (): TestRequest => http.expectOne((r) => r.url.endsWith('.get_productos'));
  const answer = (req: TestRequest, data: any[], total: number) => {
    const limit = Number(req.request.params.get('limit'));
    const offset = Number(req.request.params.get('offset'));
    req.flush({ message: { data, total, limit, offset, has_next: offset + data.length < total } });
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: CompanyCapabilitiesService, useValue: { activeBusinessId: 'NEG-1', activeWarehouse: { name: 'BOD-1' } } },
      ],
    });
    service = TestBed.inject(ProductsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sin limit lee todas las páginas de 500 y devuelve un arreglo en orden', () => {
    let result: any;
    service.getAll(1, undefined, 0, '', undefined, undefined, false, true).subscribe((r) => (result = r));
    for (const [offset, count] of [[0, 500], [500, 500], [1000, 7]]) {
      const req = next();
      expect(req.request.params.get('limit')).toBe('500');
      expect(req.request.params.get('offset')).toBe(String(offset));
      expect(req.request.params.get('flatten_variants')).toBe('1');
      expect(req.request.params.get('business')).toBe('NEG-1');
      expect(req.request.params.get('warehouse')).toBe('BOD-1');
      expect(result).toBeUndefined();
      answer(req, rows(offset, count), 1007);
    }
    expect(Array.isArray(result)).toBeTrue();
    expect(result.length).toBe(1007);
    expect(result[0].name).toBe('P-0');
    expect(result[1006].name).toBe('P-1006');
    expect(result[0].nombre).toBe('Producto 0');
  });

  it('un catálogo que cabe en una página hace una sola consulta; vacío devuelve []', () => {
    let result: any;
    service.getAll(1).subscribe((r) => (result = r));
    answer(next(), rows(0, 500), 500);
    expect(result.length).toBe(500);
    service.getAll(1).subscribe((r) => (result = r));
    answer(next(), [], 0);
    expect(result).toEqual([]);
  });

  it('corta si el backend dice que hay más pero manda una página vacía', () => {
    let result: any;
    service.getAll(1).subscribe((r) => (result = r));
    next().flush({ message: { data: [], total: 10, has_next: true, offset: 0 } });
    expect(result).toEqual([]);
  });

  it('si falla una página intermedia el llamador recibe error y no un catálogo parcial', () => {
    let result: any;
    let failed = false;
    service.getAll(1).subscribe({ next: (r) => (result = r), error: () => (failed = true) });
    answer(next(), rows(0, 500), 900);
    next().flush('x', { status: 500, statusText: 'Error' });
    expect(failed).toBeTrue();
    expect(result).toBeUndefined();
  });

  it('con limit devuelve solo esa página con total y has_next', () => {
    let result: any;
    service.getAll(1, 20, 40).subscribe((r) => (result = r));
    const req = next();
    expect(req.request.params.get('limit')).toBe('20');
    expect(req.request.params.get('offset')).toBe('40');
    answer(req, rows(40, 20), 95);
    expect(result.message.data.length).toBe(20);
    expect(result.message).toEqual(jasmine.objectContaining({ total: 95, limit: 20, offset: 40, has_next: true }));
  });
});
