import { toast } from 'ngx-sonner';
import { Subject } from 'rxjs';
import { NewOrderAlertService } from './new-order-alert.service';

describe('Avisos de pedidos por confirmar', () => {
  let events$: Subject<any>;
  let confirmation: any;
  let station: any;
  let capabilities: any;
  let service: NewOrderAlertService;
  let sound: jasmine.Spy;

  const items = (...names: string[]) => names.map((name) => ({ name, item_name: `Plato ${name}`, qty: 1, kitchen_status: 'Por confirmar' }));
  const order = (extra: any = {}) => ({ name: 'A', status: 'Ingresada', table_name: '4', waiter: 'mesero@example.com', waiter_name: 'Meche', items: items('1', '2'), ...extra });
  const emit = (event_type: string, action: string, data: any) => events$.next({ business: 'NEG-1', event_type, action, data });

  /** Caja confirma y cobra; el mesero marcado solo toma pedidos. */
  function start(who: 'caja' | 'mesero', email = 'caja@example.com'): void {
    const cashier = who === 'caja';
    localStorage.setItem('user', JSON.stringify({ email }));
    events$ = new Subject();
    confirmation = { available: cashier, reminder$: new Subject<void>(), confirm: jasmine.createSpy('confirm'), openDialog: jasmine.createSpy('openDialog') };
    station = jasmine.createSpyObj('station', ['reportStartup', 'autoPrint', 'printComanda', 'openWindow']);
    station.available = false;
    station.autoPrintActive = false;
    station.autoPrint.and.resolveTo(true);
    capabilities = {
      isEnabled: () => true,
      hasPermission: (p: string) => cashier || p !== 'billing.create',
      ordersNeedConfirmation: !cashier,
    };
    const realtime: any = { events$, activate: jasmine.createSpy('activate') };
    service = new NewOrderAlertService(realtime, capabilities, station, confirmation);
    sound = spyOn<any>(service, 'playSound');
    service.start();
  }

  beforeEach(() => {
    for (const kind of ['success', 'warning', 'error', 'dismiss'] as const) spyOn(toast, kind);
  });
  afterEach(() => localStorage.removeItem('user'));

  describe('en Caja', () => {
    it('avisa una sola vez por el mismo conjunto de productos, con Confirmar y Revisar', () => {
      start('caja');
      emit('order.pending', 'created', order());
      emit('order.pending', 'created', order());
      expect(toast.warning).toHaveBeenCalledTimes(1);
      expect(sound).toHaveBeenCalledTimes(1);
      const [title, options] = (toast.warning as jasmine.Spy).calls.mostRecent().args as any[];
      expect(title).toBe('Por confirmar · Mesa 4');
      expect(options.description).toBe('Meche · 2 productos');
      expect(options.action.label).toBe('Confirmar');
      expect(options.cancel.label).toBe('Revisar');
      options.action.onClick();
      expect(confirmation.confirm).toHaveBeenCalledWith(jasmine.objectContaining({ name: 'A' }));
      options.cancel.onClick();
      expect(confirmation.openDialog).toHaveBeenCalledWith('A');

      emit('order.updated', 'items_pending', order({ items: items('1', '2', '3') }));
      expect(toast.warning).toHaveBeenCalledTimes(2);
    });

    it('al resolverse descarta el aviso', () => {
      start('caja');
      emit('order.updated', 'items_rejected', order({ items: [] }));
      expect(toast.dismiss).toHaveBeenCalledWith('por-confirmar-A');
      expect(toast.warning).not.toHaveBeenCalled();
    });

    it('lo confirmado no repite el aviso de pedido nuevo, pero sí autoimprime', () => {
      start('caja');
      station.autoPrintActive = true;
      station.autoPrint.and.resolveTo(false);
      const sent = [{ name: '1', qty: 1, kitchen_status: 'Pendiente', addition_batch: 1 }];
      emit('order.created', 'confirmed', order({ confirmed_by: 'otra@example.com', items: sent }));
      emit('order.updated', 'items_added', order({ name: 'B', confirmed_by: 'otra@example.com', addition_batch: 1, items: sent }));
      expect(station.autoPrint.calls.allArgs()).toEqual([['A', false, 'A', 'Mesa 4'], ['B', true, 'B#1', 'Mesa 4']]);
      expect(toast.success).not.toHaveBeenCalled();
      expect(sound).not.toHaveBeenCalled();
    });

    it('el recordatorio hace sonar el aviso', () => {
      start('caja');
      confirmation.reminder$.next();
      expect(sound).toHaveBeenCalledTimes(1);
    });
  });

  describe('para el mesero marcado', () => {
    it('su dueño recibe «Caja confirmó»', () => {
      start('mesero', 'Mesero@example.com');
      emit('order.created', 'confirmed', order({ confirmed_by: 'caja@example.com', items: [] }));
      expect(toast.success).toHaveBeenCalledOnceWith('Caja confirmó · Mesa 4', jasmine.anything());
    });

    it('recibe «Caja no aceptó» con los productos y el motivo', () => {
      start('mesero', 'mesero@example.com');
      emit('order.updated', 'items_rejected', order({ items: [], rejected_items: [{ qty: 2, item_name: 'Ceviche' }], reject_reason: 'Se acabó' }));
      expect(toast.error).toHaveBeenCalledOnceWith('Caja no aceptó · Mesa 4', jasmine.objectContaining({ description: '2 × Ceviche: Se acabó' }));
      expect(sound).toHaveBeenCalledTimes(1);
    });

    it('otro mesero no recibe nada', () => {
      start('mesero', 'otro@example.com');
      emit('order.created', 'confirmed', order({ confirmed_by: 'caja@example.com', items: [] }));
      emit('order.updated', 'items_rejected', order({ items: [], rejected_items: [{ qty: 1, item_name: 'X' }], reject_reason: 'R' }));
      emit('order.pending', 'created', order());
      expect(toast.success).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
      expect(toast.warning).not.toHaveBeenCalled();
    });
  });
});
