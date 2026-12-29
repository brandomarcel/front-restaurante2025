import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faTrash, faUserPlus } from '@fortawesome/free-solid-svg-icons';
import { NgxSpinnerService } from 'ngx-spinner';
import { toast } from 'ngx-sonner';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { AlertService } from 'src/app/core/services/alert.service';
import { UtilsService } from 'src/app/core/services/utils.service';
import { CustomersService } from 'src/app/services/customers.service';
import { FrappeSocketService } from 'src/app/services/frappe-socket.service';
import { InvoiceCollectionsService } from 'src/app/services/invoice-collections.service';
import { InvoicesService } from 'src/app/services/invoices.service';
import { PaymentsService } from 'src/app/services/payments.service';
import { PrintService } from 'src/app/services/print.service';
import { ProductsService } from 'src/app/services/products.service';
import { InvoicingComponent } from './invoicing.component';

describe('Facturar — stock en vivo y relectura', () => {
  const water = () => ({ name: 'AGUA', nombre: 'AGUA', precio: 1, isactive: 1, controlar_inventario: 1, stock_actual: 5 });
  let getAll: jasmine.Spy;
  let socket: any;
  let spinner: any;
  let saved: Record<string, string>;
  let component: any;
  let fixture: any;

  const notice = (item: string, stock: number) =>
    socket.on.calls.mostRecent().args[1]({ business: 'BIZ-1', items: [{ item, warehouse: null, variant_of: null, stock }] });

  beforeEach(() => {
    saved = {};
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; saved[k] = localStorage.getItem(k)!; }
    localStorage.clear();
    localStorage.setItem('active_business', 'BIZ-1');
    localStorage.setItem('company_capabilities', JSON.stringify({
      features: { billing: true, direct_invoice: true, inventory: true }, permissions: { '*': true },
      business: { name: 'BIZ-1' }, businesses: [{ name: 'BIZ-1' }], loaded: true,
    }));
    spyOn(toast, 'error');
    getAll = jasmine.createSpy('getAll').and.callFake(() => of([water(), { name: 'ARROZ', is_ingredient: 1 }]));
    socket = {
      connect: () => undefined, on: jasmine.createSpy('on'), off: jasmine.createSpy('off'),
      connected$: new BehaviorSubject(true),
    };
    spinner = { open: 0, show() { this.open++; }, hide() { this.open--; } };

    TestBed.configureTestingModule({
      imports: [InvoicingComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: FrappeSocketService, useValue: socket },
        { provide: ProductsService, useValue: { getAll } },
        { provide: CustomersService, useValue: { searchClientes: () => of([]), get_cliente_by_identificacion: () => of({}) } },
        { provide: PaymentsService, useValue: { getAll: () => of([]) } },
        { provide: PrintService, useValue: {} },
        { provide: NgxSpinnerService, useValue: spinner },
        { provide: AlertService, useValue: {} },
        { provide: InvoicesService, useValue: {} },
        { provide: InvoiceCollectionsService, useValue: {} },
        { provide: UtilsService, useValue: { getSoloFechaEcuador: () => '2026-12-29' } },
      ],
    });
    TestBed.inject(FaIconLibrary).addIcons(faTrash, faUserPlus);
    fixture = TestBed.createComponent(InvoicingComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    component.ngOnDestroy();
    localStorage.clear();
    Object.entries(saved).forEach(([k, v]) => localStorage.setItem(k, v));
  });

  it('el aviso cambia el stock sin volver a leer', fakeAsync(() => {
    notice('AGUA', 1);
    tick(3000);
    expect(component.products.map((p: any) => [p.name, p.stock_actual])).toEqual([['AGUA', 1]]);
    expect(getAll).toHaveBeenCalledTimes(1);
  }));

  it('un aviso que no se resuelve con los saldos relee', fakeAsync(() => {
    notice('OTRO', 1);
    tick(1500);
    expect(getAll).toHaveBeenCalledTimes(2);
  }));

  it('un aviso con la lectura en curso no lo pisa la respuesta vieja', fakeAsync(() => {
    const read = new Subject<any[]>();
    getAll.and.returnValue(read);
    component.loadProducts();
    notice('AGUA', 1);
    read.next([water()]);
    expect(component.products[0].stock_actual).toBe(1);
    tick(3000);
  }));

  it('el spinner se cierra aunque otra lectura cancele la que lo abrió', () => {
    const slow = new Subject<any[]>();
    getAll.and.returnValues(slow, of([water()]));
    const before = spinner.open;
    component.loadProducts();
    expect(spinner.open).toBe(before + 1);
    component.handleEmissionError({ status: 417, error: { message: 'Stock insuficiente' } });
    expect(spinner.open).toBe(before);
    expect(slow.observed).toBeFalse();
  });

  it('cuando la emisión falla relee y muestra el saldo real', () => {
    getAll.and.returnValue(of([{ ...water(), stock_actual: 0 }, { name: 'ARROZ', is_ingredient: 1 }]));
    component.handleEmissionError({ status: 417, error: { message: 'Stock insuficiente' } });
    expect(component.emissionRequestFailure).toBe('rejected');
    expect(component.products.map((p: any) => [p.name, p.stock_actual])).toEqual([['AGUA', 0]]);
  });

  it('si la relectura falla conserva la lista anterior', () => {
    getAll.and.returnValue(throwError(() => ({ status: 0 })));
    component.handleEmissionError({ status: 0 });
    expect(component.emissionRequestFailure).toBe('unknown');
    expect(component.products.map((p: any) => p.stock_actual)).toEqual([5]);
  });

  it('al destruirse deja de escuchar', () => {
    const handler = socket.on.calls.mostRecent().args[1];
    component.ngOnDestroy();
    expect(socket.off).toHaveBeenCalledWith('facturada_stock:business:BIZ-1', handler);
  });
});
