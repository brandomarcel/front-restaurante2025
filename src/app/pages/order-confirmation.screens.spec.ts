import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faPrint } from '@fortawesome/free-solid-svg-icons';
import { NgxSpinnerService } from 'ngx-spinner';
import { toast } from 'ngx-sonner';
import { BehaviorSubject, of, Subject } from 'rxjs';

import { EcuadorTimePipe } from '../core/pipes/ecuador-time-pipe.pipe';
import { AlertService } from '../core/services/alert.service';
import { CompanyCapabilitiesService } from '../core/services/company-capabilities.service';
import { FrappeErrorService } from '../core/services/frappe-error.service';
import { CategoryService } from '../services/category.service';
import { CompanyService } from '../services/company.service';
import { OrderConfirmationService } from '../services/order-confirmation.service';
import { OrderSplitService } from '../services/order-split.service';
import { OrdersService } from '../services/orders.service';
import { PaymentsService } from '../services/payments.service';
import { PrintStationService } from '../services/print-station.service';
import { PrintService } from '../services/print.service';
import { ProductsService } from '../services/products.service';
import { RealtimeOrdersService } from '../services/realtime-orders.service';
import { RestaurantRealtimeService } from '../services/restaurant-realtime.service';
import { UserService } from '../services/user.service';
import { DecimalInputDirective } from '../shared/directives/decimal-input.directive';
import { OrderDetailPageComponent } from './order-detail-page/order-detail-page.component';
import { OrdersRealtimeComponent } from './orders-realtime/orders-realtime.component';
import { OrderCardComponent } from './orders-realtime/ui/order-card/order-card.component';
import { OrderModalComponent } from './orders-realtime/ui/order-modal/order-modal.component';
import { orderGroup } from './orders-realtime/ui/order-status.utils';
import { OrderTableComponent } from './orders-realtime/ui/order-table/order-table.component';
import { CartService } from './pos/services/cart.service';
import { PosMeseroComponent } from './pos/pos-mesero/pos-mesero.component';
import { UsersComponent } from './users/users.component';

const item = (name: string, status: string, extra: any = {}) =>
  ({ name, item_name: `Plato ${name}`, qty: 2, rate: 1, total_amount: 2, kitchen_status: status, unconfirmed: status === 'Por confirmar', ...extra });
const order = (name: string, items: any[], extra: any = {}) =>
  ({ name, status: 'Ingresada', creation: '2026-12-28 12:00:00', table_name: '4', items, ...extra });
const clean = (el: HTMLElement) => (el.textContent || '').replace(/\s+/g, ' ');
const labels = (el: HTMLElement) => Array.from(el.querySelectorAll('button')).map((b) => (b.textContent || '').trim() || b.getAttribute('aria-label') || '');

describe('Por confirmar — Órdenes en vivo y Cocina', () => {
  const queue = [
    order('ESPERA', [item('1', 'Por confirmar')]),
    order('MIXTA', [item('2', 'Pendiente'), item('3', 'Por confirmar')]),
  ];
  let component: OrdersRealtimeComponent;

  function open(role: 'Cocina' | 'Cajero'): void {
    const response = { message: { data: queue, total: 2 } };
    const api: any = { getKitchenOrders: () => of(response), getAll: () => of(response) };
    const realtime: any = {
      activate: () => undefined, activeBusiness: 'NEG-1', activeBusiness$: new BehaviorSubject('NEG-1'),
      events$: new Subject(), reconnected$: new Subject(), connected$: new BehaviorSubject(true),
    };
    const capabilities: any = {
      activeBusinessId: 'NEG-1', isLoaded: true, businessRole: role, restaurantKitchenVisible: true,
      hasPermission: () => true, isEnabled: () => true,
    };
    component = new OrdersRealtimeComponent(
      new RealtimeOrdersService(api, realtime), api, { getSoloFechaEcuador: () => '2026-12-28' } as any, null as any,
      null as any, null as any, realtime, capabilities, null as any,
      { acquire: async () => undefined, release: async () => undefined } as any,
      { available: role === 'Cajero', openDialog: jasmine.createSpy('openDialog') } as any
    );
    component.ngOnInit();
  }

  afterEach(() => component.ngOnDestroy());

  it('Cocina no ve lo que espera a Caja', () => {
    open('Cocina');
    expect(component.orders.map((o) => o.name)).toEqual(['MIXTA']);
    expect(component.orders[0].items.map((i: any) => i.name)).toEqual(['2']);
  });

  it('Caja ve las dos órdenes completas y puede revisarlas', () => {
    open('Cajero');
    expect(component.orders.map((o) => o.name).sort()).toEqual(['ESPERA', 'MIXTA']);
    expect(component.orders.find((o) => o.name === 'MIXTA')!.items.length).toBe(2);
    expect(component.canConfirmOrders).toBeTrue();
  });
});

describe('Por confirmar — tarjeta, tabla y ventana de la orden', () => {
  const vm = (name: string, items: any[]): any => new RealtimeOrdersService(null as any, {
    activate: () => undefined, events$: new Subject(), activeBusiness$: new Subject(),
  } as any).mapOne(order(name, items));
  const waiting = () => vm('ESPERA', [item('1', 'Por confirmar')]);
  const mixed = () => vm('MIXTA', [item('2', 'Pendiente'), item('3', 'Por confirmar')]);

  function card(o: any, canConfirm: boolean): HTMLElement {
    TestBed.inject(FaIconLibrary).addIcons(faPrint);
    const fixture = TestBed.createComponent(OrderCardComponent);
    Object.assign(fixture.componentInstance, { order: o, allowActions: true, canConfirm, now: Date.now() });
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('pedido todo en espera: sin comanda ni avance; Caja puede revisar y confirmar', () => {
    const el = card(waiting(), true);
    // El nombre de la etapa lo pone el título del grupo de la pantalla, no cada tarjeta.
    expect(orderGroup(waiting())).toBe('CONFIRM');
    expect(labels(el)).toContain('Revisar y confirmar');
    expect(labels(el)).not.toContain('Imprimir comanda');
    expect(labels(el)).not.toContain('Empezar a preparar');
    expect(labels(el)).not.toContain('Cobrar');
  });

  it('sin permiso de confirmar ofrece «Ver orden», nunca «Cobrar»', () => {
    const el = card(mixed(), false);
    expect(clean(el)).toContain('1 por confirmar');
    expect(labels(el)).toContain('Ver orden');
    expect(labels(el)).not.toContain('Cobrar');
    expect(labels(el)).toContain('Empezar a preparar');
  });

  it('la tabla aplica lo mismo', () => {
    TestBed.inject(FaIconLibrary).addIcons(faPrint);
    const fixture = TestBed.createComponent(OrderTableComponent);
    Object.assign(fixture.componentInstance, { orders: [waiting()], allowActions: true, canConfirm: true, now: Date.now() });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(labels(el)).toContain('Revisar y confirmar');
    expect(labels(el)).not.toContain('Cobrar');
    expect(el.querySelector('[title="Imprimir comanda"]')).toBeNull();
  });

  it('la ventana de la orden no deja avanzar en cocina ni cobrar lo que espera', () => {
    const modal = new OrderModalComponent();
    Object.assign(modal, { order: waiting(), allowActions: true, kitchenEnabled: true });
    expect(modal.waiting).toBeTrue();
    expect(modal.canAdvance).toBeFalse();
    expect(modal.invoiced).toBeTrue();
  });
});

describe('Por confirmar — detalle de la orden', () => {
  let confirmation: any;

  function render(items: any[]) {
    confirmation = { available: true, resolved$: new Subject<string>(), openDialog: jasmine.createSpy('openDialog') };
    const ordersApi = { getById: jasmine.createSpy('getById').and.returnValue(of({ message: { data: order('ORD-1', items, { total: 4 }) } })) };
    TestBed.configureTestingModule({
      imports: [OrderDetailPageComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => 'ORD-1' } } } },
        { provide: PrintService, useValue: {} },
        { provide: PrintStationService, useValue: {} },
        { provide: OrdersService, useValue: ordersApi },
        { provide: OrderSplitService, useValue: { getOrderSplits: () => of({}), list: () => of({}), getSplits: () => of({}) } },
        { provide: PaymentsService, useValue: { getAll: () => of([]) } },
        { provide: AlertService, useValue: {} },
        { provide: CompanyCapabilitiesService, useValue: { businessRole: 'Cajero', activeBusinessId: 'NEG-1', getEmissionBlockMessage: () => '', isEnabled: () => true, hasPermission: () => true } },
        { provide: RestaurantRealtimeService, useValue: { activate: () => undefined, events$: new Subject() } },
        { provide: OrderConfirmationService, useValue: confirmation },
      ],
    }).overrideComponent(OrderDetailPageComponent, { set: { imports: [CommonModule, FormsModule, EcuadorTimePipe], schemas: [NO_ERRORS_SCHEMA] } });
    const fixture = TestBed.createComponent(OrderDetailPageComponent);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, el: fixture.nativeElement as HTMLElement, ordersApi };
  }

  it('con todo en espera no deja cobrar, facturar, dividir ni empezar a preparar', () => {
    const { component, el } = render([item('1', 'Por confirmar')]);
    expect(component.canShowCreateInvoice).toBeFalse();
    expect(component.canCreateSplit).toBeFalse();
    expect(component.canOpenSplit).toBeFalse();
    expect(component.canCloseOrder).toBeFalse();
    expect(component.canStartPreparation).toBeFalse();
    expect(el.querySelector('#charge-title')).toBeNull();
    expect(clean(el)).toContain('Este pedido espera la confirmación de Caja.');
    const review = Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Revisar y confirmar')!;
    review.click();
    expect(confirmation.openDialog).toHaveBeenCalledWith('ORD-1');
  });

  it('con un agregado en espera tampoco cobra, pero lo ya enviado sigue su cocina', () => {
    const { component, el } = render([item('1', 'Pendiente'), item('2', 'Por confirmar')]);
    expect(component.canShowCreateInvoice).toBeFalse();
    expect(component.canOpenSplit).toBeFalse();
    expect(component.canStartPreparation).toBeTrue();
    expect(el.querySelector('#charge-title')).toBeNull();
    expect(clean(el)).toContain('Lo agregado espera la confirmación de Caja.');
    expect(clean(el)).toContain('1 por confirmar');
    expect(component.canVoidItem(component.orderItems[0])).toBeTrue();
    expect(component.canVoidItem(component.orderItems[1])).toBeFalse();
  });

  it('sin nada en espera muestra «Cobrar»', () => {
    const { component, el } = render([item('1', 'Pendiente')]);
    expect(component.canShowCreateInvoice).toBeTrue();
    expect(el.querySelector('#charge-title')).not.toBeNull();
    expect(clean(el)).not.toContain('confirmación de Caja');
  });

  it('recarga al resolverse esta orden desde la ventana, no otra', () => {
    const { ordersApi } = render([item('1', 'Por confirmar')]);
    confirmation.resolved$.next('OTRA');
    expect(ordersApi.getById).toHaveBeenCalledTimes(1);
    confirmation.resolved$.next('ORD-1');
    expect(ordersApi.getById).toHaveBeenCalledTimes(2);
  });
});

describe('Por confirmar — POS del mesero', () => {
  function render(needs: boolean, response: any = { message: {} }) {
    const router = jasmine.createSpyObj('Router', ['navigate']);
    router.navigate.and.resolveTo(true);
    const api = { create_order_v2: jasmine.createSpy('create').and.returnValue(of(response)) };
    const cart: any = {
      cart: [{ name: 'P1', quantity: 1, price: 1, line_id: 1 }], total: 1, subtotal: 1, iva: 0, totalDiscount: 0,
      clear: jasmine.createSpy('clear'), canIncrease: () => true, canAddProduct: () => true,
    };
    TestBed.configureTestingModule({
      imports: [PosMeseroComponent],
      providers: [
        { provide: CartService, useValue: cart },
        { provide: ProductsService, useValue: {} },
        { provide: CategoryService, useValue: {} },
        { provide: OrdersService, useValue: api },
        { provide: NgxSpinnerService, useValue: { show: () => undefined, hide: () => undefined } },
        { provide: AlertService, useValue: { confirm: async () => ({ isConfirmed: true }) } },
        { provide: Router, useValue: router },
        { provide: CompanyCapabilitiesService, useValue: { ordersNeedConfirmation: needs, isEnabled: () => true, hasPermission: () => false, isRetailPos: false } },
        { provide: PrintService, useValue: {} },
        { provide: PrintStationService, useValue: {} },
      ],
    }).overrideComponent(PosMeseroComponent, { set: { imports: [CommonModule, FormsModule, DecimalInputDirective], schemas: [NO_ERRORS_SCHEMA] } });
    spyOn(PosMeseroComponent.prototype, 'ngOnInit');
    const fixture = TestBed.createComponent(PosMeseroComponent);
    const component = fixture.componentInstance;

    spyOn<any>(component, 'refreshProductsSilently');
    component.cartExpanded = true;
    fixture.detectChanges();
    return { fixture, component, el: fixture.nativeElement as HTMLElement };
  }

  beforeEach(() => { spyOn(toast, 'info'); spyOn(toast, 'success'); });

  it('mesero marcado: «Enviar a Caja»', () => {
    const { el } = render(true);
    expect(labels(el)).toContain('Enviar a Caja');
    expect(labels(el)).not.toContain('Enviar comanda');
  });

  it('los demás conservan «Enviar comanda»', () => {
    const { el } = render(false);
    expect(labels(el)).toContain('Enviar comanda');
    expect(labels(el)).not.toContain('Enviar a Caja');
  });

  it('avisa que quedó en Caja según la respuesta del backend', async () => {
    const { component } = render(true, { message: { pending_confirmation: 1 } });
    component.alias = 'MESA 4';
    await component.saveOrderMesero();
    expect(toast.info).toHaveBeenCalledWith('Pedido enviado a Caja. Te avisamos cuando lo confirme.');
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe('Por confirmar — casilla en Usuarios', () => {
  let users: any;
  let component: UsersComponent;
  let el: HTMLElement;
  let detect: () => void;
  const roles = [{ name: 'MESERO', label: 'Mesero' }, { name: 'CAJERO', label: 'Cajero' }];
  const mesero = { name: 'BU-1', business: 'NEG-1', user: 'mesero@example.com', full_name: 'Meche', business_role: 'MESERO', status: 'Activo', orders_need_confirmation: 1 };
  const checkbox = () => el.querySelector<HTMLInputElement>('input[formcontrolname="orders_need_confirmation"]');
  const payload = () => users.saveBusinessUser.calls.mostRecent().args[0];

  beforeEach(() => {
    users = {
      getBusinessUsers: () => of([mesero]),
      getAvailableBusinessRoles: () => of(roles),
      searchFrappeUsers: () => of([]),
      saveBusinessUser: jasmine.createSpy('save').and.returnValue(of({})),
      createFrappeUser: jasmine.createSpy('create').and.returnValue(of({})),
    };
    TestBed.configureTestingModule({
      imports: [UsersComponent],
      providers: [
        { provide: UserService, useValue: users },
        { provide: CompanyService, useValue: { get_empresa: () => of({}) } },
        { provide: CompanyCapabilitiesService, useValue: {
          activeBusinessId: 'NEG-1', activeBusiness: {}, businessRole: 'ADMINISTRADOR', usersModuleVisible: true,
          hasPermission: () => false, canManageInModule: () => true, setFromResponse: () => undefined,
        } },
        { provide: FrappeErrorService, useValue: { handle: () => 'Error' } },
        { provide: AlertService, useValue: {} },
      ],
    });
    spyOn(toast, 'success');
    spyOn(toast, 'error');
    const fixture = TestBed.createComponent(UsersComponent);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    detect = () => fixture.detectChanges();
    detect();
  });

  it('la lista marca al mesero cuyos pedidos confirma Caja', () => {
    expect(clean(el)).toContain('Caja confirma');
  });

  it('solo aparece con rol Mesero y se guarda marcada o desmarcada', () => {
    component.openEdit(mesero as any);
    detect();
    expect(checkbox()!.checked).toBeTrue();
    component.save();
    expect(payload().orders_need_confirmation).toBe(1);

    component.openEdit(mesero as any);
    detect();
    checkbox()!.click();
    component.save();
    expect(payload().orders_need_confirmation).toBe(0);
  });

  it('al cambiar a otro rol se oculta y no se envía', () => {
    component.openEdit(mesero as any);
    component.form.patchValue({ business_role: 'CAJERO' });
    detect();
    expect(checkbox()).toBeNull();
    component.save();
    expect('orders_need_confirmation' in payload()).toBeFalse();
  });

  it('se envía al crear un mesero nuevo y no queda marcada para el siguiente', () => {
    component.openCreate();
    component.form.patchValue({ user: 'n@example.com', first_name: 'N', last_name: 'U', new_password: 'Clave-123', business_role: 'MESERO', orders_need_confirmation: true });
    component.save();
    expect(users.createFrappeUser.calls.mostRecent().args[0].orders_need_confirmation).toBe(1);
    component.openCreate();
    expect(component.form.value.orders_need_confirmation).toBeFalse();
  });
});
