import { OrderVM } from 'src/app/services/realtime-orders.service';
import {
  KITCHEN_NEXT_ACTION,
  LATE_MINUTES,
  ORDER_GROUPS,
  ORDER_GROUP_TITLE,
  ORDER_STAGE_LABEL,
  formatMinutes,
  isLateOrder,
  isServed,
  itemsSummary,
  kitchenProgress,
  orderGroup,
  orderHeadline,
} from './order-status.utils';

const dish = (kitchen_status: string, extra: any = {}) => ({ kitchen_status, ...extra });
const order = (items: any[], status = 'Ingresada', extra: any = {}) => ({ name: 'O', status, items, ...extra }) as OrderVM;

describe('Órdenes — grupo de Caja', () => {
  it('reparte cada pedido en su grupo', () => {
    expect(orderGroup(order([dish('Por confirmar'), dish('Cancelado')]))).toBe('CONFIRM');
    expect(orderGroup(order([dish('Pendiente')]))).toBe('NEW');
    expect(orderGroup(order([dish('Listo'), dish('En preparacion')], 'Preparación'))).toBe('PREP');
    expect(orderGroup(order([dish('Listo'), dish('Listo'), dish('Cancelado')], 'Lista'))).toBe('READY');
    expect(orderGroup(order([dish('Entregado'), dish('Cancelado')], 'Lista'))).toBe('SERVED');
    expect(orderGroup(order([dish('Entregado')], 'Cerrada'))).toBe('CLOSED');
    expect(orderGroup(order([dish('Pendiente')], 'Cancelada'))).toBe('CANCELLED');
  });

  it('un agregado por confirmar no saca al pedido de su etapa', () => {
    expect(orderGroup(order([dish('Pendiente'), dish('Por confirmar')]))).toBe('NEW');
    expect(orderGroup(order([dish('Entregado'), dish('Por confirmar')], 'Lista'))).toBe('SERVED');
  });

  it('cerrada y cancelada mandan sobre lo que digan los platos', () => {
    expect(orderGroup(order([dish('Por confirmar')], 'Cancelada'))).toBe('CANCELLED');
    expect(orderGroup(order([dish('En preparacion')], 'Cerrada'))).toBe('CLOSED');
  });

  it('sin la función de cocina solo hay abierto, por confirmar o terminado', () => {
    expect(orderGroup(order([dish('Listo')], 'Lista'), false)).toBe('NEW');
    expect(orderGroup(order([dish('Entregado')]), false)).toBe('NEW');
    expect(orderGroup(order([dish('Por confirmar')]), false)).toBe('CONFIRM');
    expect(orderGroup(order([], 'Cerrada'), false)).toBe('CLOSED');
  });

  it('el orden de los grupos pone primero lo que pide atención', () => {
    expect(ORDER_GROUPS).toEqual(['CONFIRM', 'READY', 'PREP', 'NEW', 'SERVED', 'CLOSED', 'CANCELLED']);
    expect(ORDER_GROUPS.every((key) => !!ORDER_GROUP_TITLE[key])).toBeTrue();
    expect(ORDER_STAGE_LABEL.new).toBe('Por preparar');
    expect(KITCHEN_NEXT_ACTION).toEqual({ NEW: 'Empezar a preparar', PREP: 'Marcar listo', READY: 'Entregado' });
  });
});

describe('Órdenes — demora, avance y resumen', () => {
  const now = Date.parse('2026-12-28T12:00:00Z');
  const aged = (minutes: number, items: any[], status = 'Ingresada') =>
    order(items, status, { createdAtISO: new Date(now - minutes * 60_000).toISOString() });

  it('va demorado desde los 20 minutos, no antes', () => {
    expect(LATE_MINUTES).toBe(20);
    expect(isLateOrder(aged(19, [dish('Pendiente')]), true, now)).toBeFalse();
    expect(isLateOrder(aged(20, [dish('Pendiente')]), true, now)).toBeTrue();
    expect(isLateOrder(aged(20, [dish('En preparacion')], 'Preparación'), true, now)).toBeTrue();
  });

  it('lo listo, entregado, terminado o por confirmar nunca va demorado', () => {
    expect(isLateOrder(aged(90, [dish('Listo')], 'Lista'), true, now)).toBeFalse();
    expect(isLateOrder(aged(90, [dish('Entregado')], 'Lista'), true, now)).toBeFalse();
    expect(isLateOrder(aged(90, [dish('Entregado')], 'Cerrada'), true, now)).toBeFalse();
    expect(isLateOrder(aged(90, [dish('Pendiente')], 'Cancelada'), true, now)).toBeFalse();
    expect(isLateOrder(aged(90, [dish('Por confirmar')]), true, now)).toBeFalse();
  });

  it('sin la función de cocina nada va demorado: es una cuenta abierta', () => {
    expect(isLateOrder(aged(90, [dish('Pendiente')]), false, now)).toBeFalse();
    expect(isLateOrder(aged(90, [dish('En preparacion')], 'Preparación'), false, now)).toBeFalse();
    expect(isLateOrder(aged(90, []), false, now)).toBeFalse();
  });

  it('desde un día entero muestra días en vez de horas', () => {
    expect(formatMinutes(1439)).toBe('23 h 59 min');
    expect(formatMinutes(1440)).toBe('1 día');
    expect(formatMinutes(2879)).toBe('1 día');
    expect(formatMinutes(2880)).toBe('2 días');
  });

  it('no repite el alias que es el nombre de la mesa en otras mayúsculas', () => {
    expect(orderHeadline(order([], 'Ingresada', { tableName: 'Mesa Prueba', alias: 'MESA PRUEBA' }))).toBe('Mesa Prueba');
    expect(orderHeadline(order([], 'Ingresada', { tableName: 'Mesa Prueba', alias: 'ANA' }))).toBe('Mesa Prueba (ANA)');
  });

  it('el avance no cuenta lo anulado, lo que espera a Caja ni lo ya entregado', () => {
    const value = order([dish('Listo'), dish('En preparacion'), dish('Cancelado'), dish('Por confirmar'), dish('Entregado')]);
    expect(kitchenProgress(value)).toEqual({ done: 1, total: 2 });
    expect(kitchenProgress(order([]))).toEqual({ done: 0, total: 0 });
    expect(kitchenProgress(null)).toEqual({ done: 0, total: 0 });
  });

  it('sin platos en juego no se da por entregado', () => {
    expect(isServed(order([]))).toBeFalse();
    expect(isServed(order([dish('Cancelado')]))).toBeFalse();
  });

  it('resume lo pedido sin lo anulado', () => {
    const value = order([
      dish('Pendiente', { quantity: 2, productName: 'Encebollado' }),
      dish('Listo', { qty: 1, item_name: 'Chifles' }),
      dish('Cancelado', { qty: 5, item_name: 'Cola' }),
      dish('Pendiente'),
    ]);
    expect(itemsSummary(value)).toBe('2 Encebollado, 1 Chifles, 1 Producto');
    expect(itemsSummary(null)).toBe('');
  });
});
