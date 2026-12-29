import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { of, Subject } from 'rxjs';
import { CompanyCapabilitiesService } from 'src/app/core/services/company-capabilities.service';
import { AlertService } from 'src/app/core/services/alert.service';
import { OrderConfirmationService } from 'src/app/services/order-confirmation.service';
import { OrderSplitService } from 'src/app/services/order-split.service';
import { OrdersService } from 'src/app/services/orders.service';
import { PaymentsService } from 'src/app/services/payments.service';
import { PrintStationService } from 'src/app/services/print-station.service';
import { PrintService } from 'src/app/services/print.service';
import { RestaurantRealtimeService } from 'src/app/services/restaurant-realtime.service';
import { OrderDetailPageComponent } from './order-detail-page.component';

const cash = { payment_method: 'Efectivo', payment_code: '01', amount: 10 };
const card = { payment_method: 'Tarjeta de crédito', payment_code: '19', amount: 5.5 };

/** Cancelar una orden cobrada. Instancia sin render: solo se evalúan los getters. */
describe('Detalle de orden — cancelar y orden cobrada', () => {
  function build(order: any = {}, permissions: (p: string) => boolean = () => true): OrderDetailPageComponent {
    const capabilities: any = { businessRole: 'Cajero', isEnabled: () => true, hasPermission: permissions };
    const none: any = null;
    const component = new OrderDetailPageComponent(none, none, none, none, none, none, none, none, capabilities, none, none);
    component.order = { name: 'ORD-1', status: 'Ingresada', items: [{ qty: 1 }], ...order };
    return component;
  }

  it('se puede cancelar una orden Ingresada, en Preparación o Lista', () => {
    for (const status of ['Ingresada', 'Preparacion', 'Lista']) {
      expect(build({ status }).canCancelOrder).withContext(status).toBeTrue();
    }
  });

  it('no se cancela una orden Cerrada, Cancelada o facturada', () => {
    for (const order of [{ status: 'Cerrada' }, { status: 'Cancelada' }, { lite_invoice: 'FAC-1' }, { sri: { invoice: 'FAC-1' } }]) {
      expect(build(order).canCancelOrder).withContext(JSON.stringify(order)).toBeFalse();
    }
  });

  it('una subcuenta facturada impide cancelar; una en borrador no', () => {
    const component = build();
    component.orderSplits = [{ name: 'SPL-1' } as any];
    expect(component.canCancelOrder).toBeTrue();
    component.orderSplits = [{ name: 'SPL-1' } as any, { name: 'SPL-2', lite_invoice: 'FAC-2' } as any];
    expect(component.canCancelOrder).toBeFalse();
  });

  it('sin restaurant.orders.update no se ofrece cancelar', () => {
    expect(build({}, (p) => p !== 'restaurant.orders.update').canCancelOrder).toBeFalse();
  });

  it('solo pide Gerente cuando hay pago guardado y falta restaurant.orders.cancel_paid', () => {
    const lacks = (p: string) => p !== 'restaurant.orders.cancel_paid';
    expect(build({ payments: [cash] }, lacks).cancelNeedsManager).toBeTrue();
    expect(build({ payments: [cash] }).cancelNeedsManager).toBeFalse();
    expect(build({ payments: [] }, lacks).cancelNeedsManager).toBeFalse();
    expect(build({}, lacks).cancelNeedsManager).toBeFalse();
  });

  it('describe el cobro guardado con una y dos formas', () => {
    expect(build({ payments: [cash] }).savedPaymentsLabel).toBe('Efectivo $10.00');
    expect(build({ payments: [cash, card] }).savedPaymentsLabel).toBe('Efectivo $10.00 y Tarjeta de crédito $5.50');
  });

  it('nombra la forma de pago con la descripción del catálogo, o tal cual si no está', () => {
    const component = build({ payments: [{ payment_method: 'CASH', amount: 10 }, { payment_method: 'Vale', amount: 2 }] });
    component.paymentMethods = [{ name: 'CASH', description: 'Efectivo' }];
    expect(component.paymentLabel({ payment_method: 'CASH' })).toBe('Efectivo');
    expect(component.paymentLabel({ payment_method: 'Vale' })).toBe('Vale');
    expect(component.paymentLabel({})).toBe('');
    expect(component.savedPaymentsLabel).toBe('Efectivo $10.00 y Vale $2.00');
  });

  it('la forma de pago solo se muestra sin cobrar o al corregir', () => {
    expect(build().showPaymentForm).toBeTrue();
    const paid = build({ payments: [cash] });
    expect(paid.showPaymentForm).toBeFalse();
    paid.correctingPayment = true;
    expect(paid.showPaymentForm).toBeTrue();
  });

  it('descartar cambios cierra la corrección y repone el pago guardado', () => {
    const component = build({ payments: [cash] });
    component.correctingPayment = true;
    component.orderPayments = [{ ...card }];
    component.discardChanges();
    expect(component.correctingPayment).toBeFalse();
    expect(component.showPaymentForm).toBeFalse();
    expect(component.orderPayments[0].payment_method).toBe('Efectivo');
  });

  it('un pago escrito pero no guardado no cuenta como cobrada', () => {
    const component = build({ payments: [] }, (p) => p !== 'restaurant.orders.cancel_paid');
    component.orderPayments = [{ ...cash }];
    expect(component.itemsLockedByPayment).toBeFalse();
    expect(component.cancelNeedsManager).toBeFalse();
    expect(component.showPaymentForm).toBeTrue();
    expect(component.savedPaymentsLabel).toBe('');
  });
});

describe('Permiso restaurant.orders.cancel_paid con CompanyCapabilitiesService real', () => {
  const key = 'company_capabilities';
  let previous: string | null;

  beforeEach(() => (previous = localStorage.getItem(key)));
  afterEach(() => (previous === null ? localStorage.removeItem(key) : localStorage.setItem(key, previous)));

  function load(permissions: string[]): CompanyCapabilitiesService {
    localStorage.setItem(key, JSON.stringify({ features: { restaurant: true, orders: true }, permissions, loaded: true }));
    return TestBed.inject(CompanyCapabilitiesService);
  }

  it('Gerente (restaurant.manage) lo tiene', () => {
    expect(load(['restaurant.manage']).hasPermission('restaurant.orders.cancel_paid')).toBeTrue();
  });

  it('Cajero no lo tiene', () => {
    const cashier = load(['billing.create', 'billing.read', 'restaurant.orders.create', 'restaurant.orders.read',
      'restaurant.orders.update', 'restaurant.cash.manage']);
    expect(cashier.hasPermission('restaurant.orders.update')).toBeTrue();
    expect(cashier.hasPermission('restaurant.orders.cancel_paid')).toBeFalse();
  });
});

describe('Detalle de orden — plantilla cobrada, por cobrar y cancelada', () => {
  let fixture: ComponentFixture<OrderDetailPageComponent>;

  function render(order: any, catalog: any[] = [{ name: 'Efectivo', codigo: '01' }]): string {
    const data = { name: 'ORD-1', status: 'Ingresada', items: [{ name: 'ROW-1', product: 'P-1', item_name: 'Café', qty: 1, rate: 10 }], ...order };
    const capabilities: any = {
      businessRole: 'Cajero', activeBusinessId: 'NEG-1',
      isEnabled: () => true, hasPermission: () => true, getEmissionBlockMessage: () => null,
    };
    TestBed.configureTestingModule({
      imports: [OrderDetailPageComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => 'ORD-1' } } } },
        { provide: CompanyCapabilitiesService, useValue: capabilities },
        { provide: OrdersService, useValue: { getById: () => of({ message: { data } }) } },
        { provide: OrderSplitService, useValue: { getOrderSplits: () => of({ message: { data: { splits: [], remaining: [{ remaining_qty: 1 }] } } }) } },
        { provide: PaymentsService, useValue: { getAll: () => of(catalog) } },
        { provide: PrintService, useValue: {} },
        { provide: PrintStationService, useValue: {} },
        { provide: AlertService, useValue: {} },
        { provide: RestaurantRealtimeService, useValue: { events$: new Subject(), activate: () => {} } },
        { provide: OrderConfirmationService, useValue: { resolved$: new Subject(), available: false } },
      ],
    });
    // Igual que la app (fontawesome.provider): todos los iconos sólidos.
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    fixture = TestBed.createComponent(OrderDetailPageComponent);
    fixture.detectChanges();
    return text();
  }
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const title = () => el().querySelector('#charge-title')?.textContent?.trim();

  it('cobrada: muestra «Cobrada» y «Corregir forma de pago», sin preguntar cómo paga ni dividir', () => {
    const view = render({ payments: [cash] });
    expect(title()).toBe('Cobrada');
    expect(view).toContain('Corregir forma de pago');
    expect(view).not.toContain('¿Cómo paga?');
    expect(view).not.toContain('Dividir cuenta');
    expect(view).not.toContain('Paga con dos formas');
  });

  it('cobrada: dice «Efectivo» y no «CASH»', () => {
    const view = render({ payments: [{ payment_method: 'CASH', payment_code: '01', amount: 10 }] },
      [{ name: 'CASH', codigo: '01', description: 'Efectivo' }]);
    expect(el().querySelector('[aria-labelledby=charge-title] dl dt')!.textContent!.trim()).toBe('Efectivo');
    expect(view).not.toContain('CASH');
  });

  it('cobrada: «Corregir forma de pago» abre el selector y «No corregir» lo cierra', () => {
    render({ payments: [cash] });
    const click = (label: string) => {
      Array.from(el().querySelectorAll('button')).find((b) => b.textContent!.trim() === label)!.click();
      fixture.detectChanges();
    };
    click('Corregir forma de pago');
    expect(text()).toContain('¿Cómo pagó en realidad?');
    click('No corregir');
    expect(text()).not.toContain('¿Cómo pagó en realidad?');
  });

  it('sin cobrar: muestra «Cobrar», «¿Cómo paga?» y «Dividir cuenta»', () => {
    const view = render({ payments: [] });
    expect(title()).toBe('Cobrar');
    expect(view).toContain('¿Cómo paga?');
    expect(view).toContain('Dividir cuenta');
    expect(view).not.toContain('Corregir forma de pago');
  });

  it('cancelada: muestra quién, cuándo, motivo y lo que se había cobrado', () => {
    const view = render({
      status: 'Cancelada', payments: [cash], cancelled_by: 'ana@example.com', cancelled_by_name: 'Ana Pérez',
      cancelled_at: '2026-12-29 10:30:00', cancel_reason: 'Se acabó',
    });
    expect(view).toContain('Esta orden fue cancelada.');
    expect(view).toMatch(/Ana Pérez, 29\/12\/2026.*Motivo: Se acabó/);
    expect(view).toContain('Se había cobrado: Efectivo $10.00.');
    expect(title()).toBeUndefined();
  });

  it('cancelada sin cancelled_by: no muestra quién canceló', () => {
    const view = render({ status: 'Cancelada', cancel_reason: 'Se acabó', cancelled_at: '2026-12-29 10:30:00' });
    expect(view).toContain('Esta orden fue cancelada.');
    expect(view).not.toContain('Motivo:');
    expect(view).not.toContain('29/12/2026, ');
  });
});
