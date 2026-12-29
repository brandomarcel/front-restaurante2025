import { discardPeriodicTasks, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { toast } from 'ngx-sonner';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { CompanyCapabilitiesService } from '../core/services/company-capabilities.service';
import { FrappeErrorService } from '../core/services/frappe-error.service';
import { confirmToastId, OrderConfirmationService } from './order-confirmation.service';
import { OrdersService } from './orders.service';
import { PrintStationService } from './print-station.service';
import { RestaurantRealtimeService } from './restaurant-realtime.service';

describe('OrderConfirmationService', () => {
  let service: OrderConfirmationService;
  let api: any;
  let station: any;
  let realtime: any;
  let capabilities: any;

  const item = (name: string, status = 'Por confirmar', at = '2026-12-28 12:00:00') => ({ name, kitchen_status: status, requested_at: at, qty: 1 });
  const order = (name: string, items: any[] = [item(`${name}-1`)]) => ({ name, status: 'Ingresada', table_name: '4', items });
  const confirmed = (extra: any = {}) => ({
    message: { confirmed: 1, additional: false, auto_print: false, data: order('A', [item('A-1', 'Pendiente')]), ...extra },
  });

  beforeEach(() => {
    capabilities = { canConfirmOrders: true };
    api = jasmine.createSpyObj('api', ['getOrdersToConfirm', 'confirmOrderItems', 'rejectOrderItems']);
    api.getOrdersToConfirm.and.returnValue(of([]));
    api.confirmOrderItems.and.returnValue(of(confirmed()));
    api.rejectOrderItems.and.returnValue(of({ message: { rejected: 1, cancelled: false, data: order('A', [item('A-1', 'Cancelado')]) } }));
    station = jasmine.createSpyObj('station', ['printComanda', 'openWindow', 'autoPrint']);
    station.autoPrintActive = false;
    station.autoPrint.and.resolveTo(true);
    realtime = { events$: new Subject<any>(), reconnected$: new Subject<string>(), connected$: new BehaviorSubject<boolean>(true), activate: jasmine.createSpy('activate') };
    for (const kind of ['success', 'info', 'error', 'dismiss'] as const) spyOn(toast, kind);
    service = new OrderConfirmationService(
      api, capabilities, realtime, station, { handle: () => 'Sin insumos' } as unknown as FrappeErrorService
    );
  });

  const emit = (data: any, event_type = 'order.pending') => realtime.events$.next({ business: 'NEG-1', event_type, action: 'created', data });

  describe('arranque y lista', () => {
    it('sin permiso no hace nada', fakeAsync(() => {
      capabilities.canConfirmOrders = false;
      service.start();
      tick(120_000);
      expect(realtime.activate).not.toHaveBeenCalled();
      expect(api.getOrdersToConfirm).not.toHaveBeenCalled();
    }));

    it('es idempotente', fakeAsync(() => {
      service.start();
      service.start();
      expect(realtime.activate).toHaveBeenCalledTimes(1);
      expect(api.getOrdersToConfirm).toHaveBeenCalledTimes(1);
      discardPeriodicTasks();
    }));

    it('order.pending agrega ordenando por antigüedad y un evento sin pendientes la quita', fakeAsync(() => {
      service.start();
      emit(order('NUEVA', [item('n', 'Por confirmar', '2026-12-28 12:30:00')]));
      emit(order('VIEJA', [item('v', 'Por confirmar', '2026-12-28 11:00:00')]));
      expect(service.orders().map((o) => o.name)).toEqual(['VIEJA', 'NUEVA']);
      emit(order('VIEJA', [item('v', 'Pendiente')]), 'order.created');
      expect(service.orders().map((o) => o.name)).toEqual(['NUEVA']);
      emit({ ...order('NUEVA'), status: 'Cancelada' }, 'order.updated');
      expect(service.orders()).toEqual([]);
      discardPeriodicTasks();
    }));

    it('la consulta descarta órdenes sin pendientes; al reconectar consulta otra vez', fakeAsync(() => {
      api.getOrdersToConfirm.and.returnValue(of([order('A'), order('B', [item('b', 'Listo')])]));
      service.start();
      expect(service.orders().map((o) => o.name)).toEqual(['A']);
      realtime.reconnected$.next('NEG-1');
      expect(api.getOrdersToConfirm).toHaveBeenCalledTimes(2);
      discardPeriodicTasks();
    }));

    it('consulta cada 20 s solo sin conexión en vivo', fakeAsync(() => {
      service.start();
      tick(60_000);
      expect(api.getOrdersToConfirm).toHaveBeenCalledTimes(1);
      realtime.connected$.next(false);
      tick(40_000);
      expect(api.getOrdersToConfirm).toHaveBeenCalledTimes(3);
      discardPeriodicTasks();
    }));

    it('recuerda cada 60 s solo con pedidos en espera y la ventana cerrada', fakeAsync(() => {
      let reminders = 0;
      service.reminder$.subscribe(() => reminders++);
      service.start();
      tick(60_000);
      expect(reminders).toBe(0);
      emit(order('A'));
      tick(60_000);
      expect(reminders).toBe(1);
      service.openDialog('A');
      api.getOrdersToConfirm.and.returnValue(of([order('A')]));
      emit(order('A'));
      tick(60_000);
      expect(reminders).toBe(1);
      service.closeDialog();
      tick(60_000);
      expect(reminders).toBe(2);
      discardPeriodicTasks();
    }));
  });

  describe('confirmar', () => {
    it('manda solo los renglones en espera a la vista', () => {
      service.confirm(order('A', [item('A-0', 'Pendiente'), item('A-1'), item('A-2'), item('A-3', 'Cancelado')]));
      expect(api.confirmOrderItems).toHaveBeenCalledOnceWith('A', ['A-1', 'A-2']);
    });

    it('un doble clic no manda dos veces', () => {
      const response = new Subject<any>();
      api.confirmOrderItems.and.returnValue(response);
      service.confirm(order('A'));
      expect(service.busy()).toBe('A');
      service.confirm(order('A'));
      expect(api.confirmOrderItems).toHaveBeenCalledTimes(1);
      response.next(confirmed());
      response.complete();
      expect(service.busy()).toBe('');
    });

    it('con confirmed: 0 avisa que otra persona ya lo resolvió y no imprime', () => {
      station.autoPrintActive = true;
      api.confirmOrderItems.and.returnValue(of(confirmed({ confirmed: 0 })));
      service.orders.set([order('A')]);
      service.confirm(order('A'));
      expect(toast.info).toHaveBeenCalledWith('Mesa 4: otra persona ya lo resolvió.');
      expect(station.autoPrint).not.toHaveBeenCalled();
      expect(station.printComanda).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
      expect(service.orders()).toEqual([]);
    });

    it('sin impresión automática imprime una vez con printComanda, quita la orden y avisa', () => {
      const resolved: string[] = [];
      service.resolved$.subscribe((name) => resolved.push(name));
      service.orders.set([order('A')]);
      service.confirm(order('A'));
      expect(station.printComanda).toHaveBeenCalledOnceWith('A', false, jasmine.any(Function));
      expect(station.autoPrint).not.toHaveBeenCalled();
      expect(service.orders()).toEqual([]);
      expect(resolved).toEqual(['A']);
    });

    it('con este equipo en automático usa autoPrint con la clave del aviso en vivo', () => {
      station.autoPrintActive = true;
      service.confirm(order('A'));
      api.confirmOrderItems.and.returnValue(of(confirmed({ additional: true, data: { ...order('A', []), addition_batch: 2 } })));
      service.confirm(order('A'));
      expect(station.autoPrint.calls.allArgs()).toEqual([['A', false, 'A', 'Mesa 4'], ['A', true, 'A#2', 'Mesa 4']]);
      expect(station.printComanda).not.toHaveBeenCalled();
    });

    it('si otro equipo imprime solo, aquí no imprime pero permite reimprimir', () => {
      api.confirmOrderItems.and.returnValue(of(confirmed({ auto_print: true })));
      service.confirm(order('A'));
      expect(station.autoPrint).not.toHaveBeenCalled();
      expect(station.printComanda).not.toHaveBeenCalled();
      const options: any = (toast.success as jasmine.Spy).calls.mostRecent().args[1];
      expect(options.action.label).toBe('Reimprimir');
      options.action.onClick();
      expect(station.printComanda).toHaveBeenCalledTimes(1);
    });

    it('con error muestra el mensaje, no imprime y la orden sigue en la lista', () => {
      api.confirmOrderItems.and.returnValue(throwError(() => new Error('x')));
      api.getOrdersToConfirm.and.returnValue(of([order('A')]));
      service.orders.set([order('A')]);
      service.confirm(order('A'));
      expect(toast.error).toHaveBeenCalledWith('No se pudo confirmar · Mesa 4', jasmine.objectContaining({ description: 'Sin insumos' }));
      expect(station.printComanda).not.toHaveBeenCalled();
      expect(station.autoPrint).not.toHaveBeenCalled();
      expect(service.orders().map((o) => o.name)).toEqual(['A']);
      expect(service.busy()).toBe('');
    });
  });

  describe('ventana y aviso', () => {
    const open = (...names: string[]) => {
      service.orders.set(names.map((name) => order(name)));
      api.getOrdersToConfirm.and.returnValue(of(names.map((name) => order(name))));
      service.openDialog(names[0]);
    };

    it('al abrirla quita el aviso de cada orden en espera', () => {
      open('A', 'B');
      expect(confirmToastId('A')).toBe('por-confirmar-A');
      expect((toast.dismiss as jasmine.Spy).calls.allArgs()).toEqual([['por-confirmar-A'], ['por-confirmar-B']]);
      expect(service.dialogOpen()).toBeTrue();
    });

    it('se cierra al confirmar o rechazar la última orden', () => {
      open('A');
      service.confirm(order('A'));
      expect(service.dialogOpen()).toBeFalse();
      expect(service.focused()).toBe('');

      open('A');
      service.reject(order('A'), ['A-1'], 'unavailable', '', () => undefined);
      expect(service.dialogOpen()).toBeFalse();
    });

    it('sigue abierta si queda otra orden', () => {
      open('A', 'B');
      service.confirm(order('A'));
      expect(service.dialogOpen()).toBeTrue();
      service.orders.set([order('A'), order('B')]);
      service.reject(order('A'), ['A-1'], 'unavailable', '', () => undefined);
      expect(service.dialogOpen()).toBeTrue();
      expect(service.orders().map((o) => o.name)).toEqual(['B']);
    });

    it('con error sigue abierta', () => {
      open('A');
      api.confirmOrderItems.and.returnValue(throwError(() => new Error('x')));
      service.confirm(order('A'));
      expect(service.dialogOpen()).toBeTrue();
    });
  });

  describe('rechazar', () => {
    it('manda ids, motivo y detalle y llama done solo si salió bien', () => {
      const done = jasmine.createSpy('done');
      service.orders.set([order('A')]);
      service.reject(order('A'), ['A-1'], 'other', 'sin gas', done);
      expect(api.rejectOrderItems).toHaveBeenCalledOnceWith('A', ['A-1'], 'other', 'sin gas');
      expect(done).toHaveBeenCalledTimes(1);
      expect(toast.success).toHaveBeenCalledWith('Producto rechazado · Mesa 4');
      expect(service.orders()).toEqual([]);
    });

    it('con error no llama done y conserva la orden', () => {
      const done = jasmine.createSpy('done');
      api.rejectOrderItems.and.returnValue(throwError(() => new Error('x')));
      api.getOrdersToConfirm.and.returnValue(of([order('A')]));
      service.orders.set([order('A')]);
      service.reject(order('A'), ['A-1'], 'unavailable', '', done);
      expect(done).not.toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalled();
      expect(service.orders().map((o) => o.name)).toEqual(['A']);
    });

    it('sin productos no llama al backend', () => {
      service.reject(order('A'), [], 'other', 'abc', () => undefined);
      expect(api.rejectOrderItems).not.toHaveBeenCalled();
    });
  });
});

describe('OrdersService — contrato de pedidos por confirmar', () => {
  let service: OrdersService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        { provide: CompanyCapabilitiesService, useValue: { activeBusinessId: 'NEG-1' } },
        { provide: FrappeErrorService, useValue: { handle: () => '' } },
      ],
    });
    service = TestBed.inject(OrdersService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('consulta los pendientes del negocio activo', () => {
    let rows: any[] | undefined;
    service.getOrdersToConfirm().subscribe((value) => (rows = value));
    const request = http.expectOne((r) => r.url.endsWith('.get_orders_to_confirm'));
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('business')).toBe('NEG-1');
    request.flush({ message: { data: [{ name: 'A' }] } });
    expect(rows).toEqual([{ name: 'A' }]);
  });

  it('confirma y rechaza por POST con renglones, motivo y detalle recortado', () => {
    service.confirmOrderItems('A', ['A-1']).subscribe();
    const confirm = http.expectOne((r) => r.url.endsWith('.confirm_order_items'));
    expect(confirm.request.method).toBe('POST');
    expect(confirm.request.body).toEqual({ order_name: 'A', items: ['A-1'], business: 'NEG-1' });
    confirm.flush({ message: {} });

    service.rejectOrderItems('A', ['A-1'], 'other', '  sin gas  ').subscribe();
    const reject = http.expectOne((r) => r.url.endsWith('.reject_order_items'));
    expect(reject.request.body).toEqual({ order_name: 'A', items: ['A-1'], reason: 'other', comment: 'sin gas', business: 'NEG-1' });
    reject.flush({ message: {} });
  });
});
