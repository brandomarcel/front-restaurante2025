import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { toast } from 'ngx-sonner';
import { BehaviorSubject, of, Subject } from 'rxjs';

import { CompanyCapabilitiesService } from 'src/app/core/services/company-capabilities.service';
import { UtilsService } from 'src/app/core/services/utils.service';
import { WakeLockService } from 'src/app/core/services/wake-lock.service';
import { OrderConfirmationService } from 'src/app/services/order-confirmation.service';
import { OrdersService } from 'src/app/services/orders.service';
import { PrintStationService } from 'src/app/services/print-station.service';
import { PrintService } from 'src/app/services/print.service';
import { RealtimeOrdersService } from 'src/app/services/realtime-orders.service';
import { RestaurantRealtimeService } from 'src/app/services/restaurant-realtime.service';
import { OrdersRealtimeComponent } from './orders-realtime.component';

const VIEW_KEY = 'facturada.kds.view';
const dish = (name: string, kitchen_status: string) => ({ name, item_name: `Plato ${name}`, qty: 1, kitchen_status });
const raw = (name: string, items: any[], status = 'Ingresada', minutes = 5, extra: any = {}) => ({
  name,
  status,
  items,
  createdAtISO: new Date(Date.now() - minutes * 60_000).toISOString(),
  ...extra,
});

interface Options {
  role?: string;
  kitchen?: boolean;
  permissions?: boolean;
  rows?: any[];
}

function fakes({ role = 'Cajero', kitchen = true, permissions = true, rows = [] }: Options = {}) {
  const response = { message: { data: rows, total: rows.length } };
  const api = {
    getAll: () => of(response),
    getKitchenOrders: () => of(response),
    updateKitchenOrderStatus: jasmine.createSpy('updateOrder').and.returnValue(of({ message: {} })),
    updateKitchenItemStatus: jasmine.createSpy('updateItem').and.returnValue(of({ message: {} })),
  };
  const realtime: any = {
    activate: () => undefined,
    activeBusiness: 'NEG-1',
    activeBusiness$: new BehaviorSubject('NEG-1'),
    events$: new Subject(),
    reconnected$: new Subject(),
    connected$: new BehaviorSubject(true),
  };
  const capabilities: any = {
    activeBusinessId: 'NEG-1',
    isLoaded: true,
    businessRole: role,
    restaurantKitchenVisible: kitchen,
    hasPermission: () => permissions,
    isEnabled: () => kitchen,
  };
  return { api, realtime, capabilities, rt: new RealtimeOrdersService(api as any, realtime) };
}

function build(options: Options = {}) {
  const f = fakes(options);
  const component = new OrdersRealtimeComponent(
    f.rt,
    f.api as any,
    { getSoloFechaEcuador: () => '2026-12-28' } as any,
    null as any,
    null as any,
    null as any,
    f.realtime,
    f.capabilities,
    null as any,
    { acquire: async () => undefined, release: async () => undefined } as any,
    { available: false } as any,
  );
  return { component, api: f.api, rt: f.rt };
}

describe('Órdenes en vivo — grupos de Caja', () => {
  let component: OrdersRealtimeComponent;

  const rows = [
    raw('NUEVA-RECIENTE', [dish('1', 'Pendiente')], 'Ingresada', 2),
    raw('CERRADA-VIEJA', [dish('2', 'Entregado')], 'Cerrada', 90),
    raw('NUEVA-ANTIGUA', [dish('3', 'Pendiente')], 'Ingresada', 40, { table_name: 'Terraza 2' }),
    raw('CERRADA-NUEVA', [dish('4', 'Entregado')], 'Cerrada', 10),
    raw('LISTA', [dish('5', 'Listo')], 'Lista', 8),
    raw('CANCELADA', [dish('6', 'Cancelado')], 'Cancelada', 8),
  ];

  beforeEach(() => {
    localStorage.removeItem(VIEW_KEY);
    component = build({ rows }).component;
    component.ngOnInit();
  });
  afterEach(() => component.ngOnDestroy());

  const names = (key: string) => component.cajaGroups.find((g) => g.key === key)!.orders.map((o) => o.name);

  it('muestra los grupos en orden de atención y sin grupos vacíos', () => {
    expect(component.cajaGroups.map((g) => g.key)).toEqual(['READY', 'NEW', 'CLOSED', 'CANCELLED']);
    expect(component.cajaGroups[1].title).toBe('Por preparar');
  });

  it('en curso va primero lo que más espera; lo terminado, lo más reciente', () => {
    expect(names('NEW')).toEqual(['NUEVA-ANTIGUA', 'NUEVA-RECIENTE']);
    expect(names('CLOSED')).toEqual(['CERRADA-NUEVA', 'CERRADA-VIEJA']);
  });

  it('cerrados y cancelados van plegados; se abren con «Ver» y al buscar', () => {
    const open = () => component.cajaGroups.map((g) => component.isGroupOpen(g));
    expect(open()).toEqual([true, true, false, false]);
    component.showFinished = true;
    expect(open()).toEqual([true, true, true, true]);
    component.showFinished = false;
    component.search = 'CERRADA';
    expect(component.cajaGroups.map((g) => component.isGroupOpen(g))).toEqual([true]);
    component.search = '   ';
    expect(open()).toEqual([true, true, false, false]);
  });

  it('busca por el nombre de la mesa, en Caja y en Cocina', () => {
    component.search = 'terraza';
    expect(component.filteredOrders.map((o) => o.name)).toEqual(['NUEVA-ANTIGUA']);
    expect(component.kitchenBaseOrders.map((o) => o.name)).toEqual(['NUEVA-ANTIGUA']);
  });

  it('sin la función de cocina el grupo abierto se llama «Abiertos»', () => {
    component.ngOnDestroy();
    component = build({ rows, kitchen: false }).component;
    component.ngOnInit();
    expect(component.cajaGroups.map((g) => g.title)).toEqual(['Abiertos', 'Cerrados', 'Cancelados']);
  });
});

describe('Órdenes en vivo — plegado en pantalla', () => {
  afterEach(() => localStorage.removeItem(VIEW_KEY));

  it('el botón «Ver» abre los cerrados', () => {
    localStorage.removeItem(VIEW_KEY);
    const f = fakes({
      rows: [raw('CERRADA-1', [dish('1', 'Entregado')], 'Cerrada'), raw('ESPERA', [dish('2', 'Por confirmar')])],
    });
    TestBed.configureTestingModule({
      imports: [OrdersRealtimeComponent],
      providers: [
        provideRouter([]),
        { provide: RealtimeOrdersService, useValue: f.rt },
        { provide: OrdersService, useValue: f.api },
        { provide: UtilsService, useValue: { getSoloFechaEcuador: () => '2026-12-28' } },
        { provide: PrintService, useValue: {} },
        { provide: PrintStationService, useValue: {} },
        { provide: RestaurantRealtimeService, useValue: f.realtime },
        { provide: CompanyCapabilitiesService, useValue: f.capabilities },
        { provide: WakeLockService, useValue: { acquire: async () => undefined, release: async () => undefined } },
        { provide: OrderConfirmationService, useValue: { available: false } },
      ],
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    const fixture = TestBed.createComponent(OrdersRealtimeComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const toggle = el.querySelector<HTMLButtonElement>('.group-toggle')!;

    const heads = Array.from(el.querySelectorAll('.group-head')).map((h) => h.textContent!.replace(/\s+/g, ' ').trim());
    expect(heads).toEqual(['Por confirmar (1)', 'Cerrados (1) Ver']);
    expect(el.querySelectorAll('app-order-table').length).toBe(1);
    expect(toggle.textContent!.trim()).toBe('Ver');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.textContent!.trim()).toBe('Ocultar');
    expect(el.querySelectorAll('app-order-table').length).toBe(2);
    fixture.destroy();
  });
});

describe('Órdenes en vivo — vista recordada', () => {
  const opened: OrdersRealtimeComponent[] = [];
  const start = (options: Options = {}) => {
    const component = build(options).component;
    opened.push(component);
    component.ngOnInit();
    return component;
  };

  beforeEach(() => localStorage.removeItem(VIEW_KEY));
  afterEach(() => {
    opened.splice(0).forEach((c) => c.ngOnDestroy());
    localStorage.removeItem(VIEW_KEY);
  });

  it('guarda la vista elegida y la vuelve a abrir', () => {
    const first = start();
    expect(first.viewMode).toBe('normal');
    first.setViewMode('cocina');
    expect(localStorage.getItem(VIEW_KEY)).toBe('cocina');
    expect(start().viewMode).toBe('cocina');
    first.setViewMode('normal');
    expect(start().viewMode).toBe('normal');
  });

  it('no aplica «cocina» a quien no puede cambiar de vista', () => {
    localStorage.setItem(VIEW_KEY, 'cocina');
    expect(start({ permissions: false }).viewMode).toBe('normal');
    expect(start({ kitchen: false }).viewMode).toBe('normal');
  });

  it('el rol Cocina siempre abre Cocina', () => {
    localStorage.setItem(VIEW_KEY, 'normal');
    expect(start({ role: 'Cocina' }).viewMode).toBe('cocina');
  });

  it('un almacenamiento que falla no rompe la pantalla', () => {
    spyOn(Storage.prototype, 'getItem').and.throwError('bloqueado');
    spyOn(Storage.prototype, 'setItem').and.throwError('bloqueado');
    const component = start();
    expect(component.viewMode).toBe('normal');
    component.setViewMode('cocina');
    expect(component.viewMode).toBe('cocina');
  });
});

describe('Órdenes en vivo — avances de cocina', () => {
  let component: OrdersRealtimeComponent;
  let api: ReturnType<typeof build>['api'];
  let rt: RealtimeOrdersService;
  let success: jasmine.Spy;

  beforeEach(() => {
    ({ component, api, rt } = build());
    success = spyOn(toast, 'success');
    spyOn(toast, 'error');
  });

  const vm = (items: any[], status = 'Ingresada') => rt.mapOne(raw('A', items, status, 5, { table_name: 'Mesa 4' }));

  it('al empezar un pedido con platos ya listos solo arranca lo pendiente', () => {
    component.toPreparacion(vm([dish('1', 'Listo'), dish('2', 'Pendiente'), dish('3', 'Entregado')]));
    expect(api.updateKitchenOrderStatus).toHaveBeenCalledOnceWith('A', 'En preparacion', { '2': 'En preparacion' });
  });

  it('sin platos listos mueve el pedido completo, sin mapa', () => {
    component.toPreparacion(vm([dish('1', 'Pendiente'), dish('2', 'Pendiente')]));
    expect(api.updateKitchenOrderStatus).toHaveBeenCalledOnceWith('A', 'En preparacion', undefined);
  });

  it('cada avance exige que el pedido esté en la etapa anterior', () => {
    const prep = vm([dish('1', 'En preparacion')], 'Preparación');
    component.toPreparacion(prep);
    component.toEntregado(prep);
    expect(api.updateKitchenOrderStatus).not.toHaveBeenCalled();
    component.toLista(prep);
    expect(api.updateKitchenOrderStatus).toHaveBeenCalledOnceWith('A', 'Listo', undefined);
  });

  const respond = (items: any[], status: string) =>
    api.updateKitchenItemStatus.and.returnValue(of({ message: { data: raw('A', items, status) } }));
  const markLast = () => {
    const order = vm([dish('1', 'En preparacion')], 'Preparación');
    component.updateKitchenItem({ order, item: order.items[0], kitchenStatus: 'Listo' });
  };

  it('el último plato avisa que está listo y «Deshacer» lo devuelve a preparación', () => {
    respond([dish('1', 'Listo')], 'Lista');
    markLast();
    expect(success).toHaveBeenCalledTimes(1);
    const [message, options] = success.calls.mostRecent().args;
    expect(message).toBe('Mesa 4: listo para entregar.');
    expect(options.action.label).toBe('Deshacer');
    options.action.onClick();
    expect(api.updateKitchenItemStatus.calls.mostRecent().args).toEqual(['A', '1', 'En preparacion']);
  });

  it('si el pedido volvió cerrado avisa sin «Deshacer»', () => {
    respond([dish('1', 'Listo')], 'Cerrada');
    markLast();
    expect(success.calls.mostRecent().args[1].action).toBeUndefined();
  });

  it('mientras queden platos no hay aviso', () => {
    respond([dish('1', 'Listo'), dish('2', 'En preparacion')], 'Preparación');
    markLast();
    expect(success).not.toHaveBeenCalled();
  });
});

describe('Órdenes en vivo — espera promedio de Cocina', () => {
  const label = (...minutes: number[]) => {
    const { component, rt } = build();
    component.orders = minutes.map((value, i) => rt.mapOne(raw(`P${i}`, [dish(`${i}`, 'Pendiente')], 'Ingresada', value)));
    return component.kitchenAverageLabel;
  };

  it('promedia en minutos, horas o días y nunca baja de 1 minuto', () => {
    expect(label(0)).toBe('1 min');
    expect(label(10, 20)).toBe('15 min');
    expect(label(90)).toBe('1 h 30 min');
    expect(label(2880)).toBe('2 días');
  });
});
