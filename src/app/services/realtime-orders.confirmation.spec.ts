import { BehaviorSubject, Subject } from 'rxjs';
import { OrderVM, RealtimeOrdersService } from './realtime-orders.service';

describe('Órdenes en vivo — pedidos por confirmar', () => {
  let events$: Subject<any>;
  let service: RealtimeOrdersService;
  let orders: OrderVM[];
  let count: number;

  const data = (status: string, modified: string, extra: any = {}) =>
    ({ name: 'A', status: 'Ingresada', modified, creation: '2026-12-28 12:00:00', items: [{ name: '1', kitchen_status: status }], ...extra });
  const emit = (event_type: string, action: string, payload: any) => events$.next({ business: 'NEG-1', event_type, action, data: payload });

  beforeEach(() => {
    events$ = new Subject();
    service = new RealtimeOrdersService(null as any, {
      activate: () => undefined, activeBusiness: 'NEG-1', events$, activeBusiness$: new BehaviorSubject('NEG-1'),
    } as any);
    service.streamOrders().subscribe((rows) => (orders = rows));
    service.streamNewCount().subscribe((n) => (count = n));
  });

  it('order.pending se muestra pero no cuenta como nueva', () => {
    emit('order.pending', 'created', data('Por confirmar', '1'));
    expect(orders.map((o) => o.name)).toEqual(['A']);
    expect(count).toBe(0);
  });

  it('al confirmarse cuenta como nueva una vez y no se duplica', () => {
    emit('order.pending', 'created', data('Por confirmar', '1'));
    emit('order.created', 'confirmed', data('Pendiente', '2'));
    expect(count).toBe(1);
    expect(orders.length).toBe(1);
    expect((orders[0].items[0] as any).kitchen_status).toBe('Pendiente');
    emit('order.updated', 'status', data('En preparacion', '3'));
    expect(count).toBe(1);
    expect(orders.length).toBe(1);
  });

  it('Cocina (cola ya filtrada) cuenta como nueva la orden recién confirmada', () => {
    service.replaceOrders([]);
    emit('order.created', 'confirmed', data('Pendiente', '2'));
    expect(count).toBe(1);
    expect(orders.length).toBe(1);
  });

  it('un agregado por confirmar no cuenta como orden nueva aunque Cocina ya no tenga la orden en su cola', () => {
    // Todo lo anterior se entregó: la cola de Cocina no tiene la orden y el mesero marcado agrega algo.
    service.replaceOrders([]);
    emit('order.updated', 'items_pending', data('Entregado', '2', {
      status: 'Preparacion',
      items: [{ name: '1', kitchen_status: 'Entregado' }, { name: '2', kitchen_status: 'Por confirmar' }],
    }));
    expect(count).toBe(0);
  });

  const pair = (first: string, second: string) =>
    ({ status: 'Preparacion', items: [{ name: '1', kitchen_status: first }, { name: '2', kitchen_status: second }] });

  it('un agregado confirmado cuenta como nuevo si Cocina ya había entregado lo anterior', () => {
    emit('order.updated', 'items_pending', data('', '2', pair('Entregado', 'Por confirmar')));
    emit('order.updated', 'items_added', data('', '3', { ...pair('Entregado', 'Pendiente'), confirmed_by: 'caja@example.com' }));
    expect(count).toBe(1);
    expect(orders.length).toBe(1);
  });

  it('un agregado confirmado no cuenta como orden nueva si Cocina todavía la tenía en pantalla', () => {
    emit('order.updated', 'items_pending', data('', '2', pair('En preparacion', 'Por confirmar')));
    emit('order.updated', 'items_added', data('', '3', { ...pair('En preparacion', 'Pendiente'), confirmed_by: 'caja@example.com' }));
    expect(count).toBe(0);
  });

  it('rechazar un agregado no cuenta como orden nueva', () => {
    emit('order.updated', 'items_rejected', data('', '2', pair('Entregado', 'Cancelado')));
    expect(count).toBe(0);
  });
});
