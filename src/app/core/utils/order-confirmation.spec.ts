import { isHiddenFromKitchen, isWaitingConfirmation, orderPlace, unconfirmedItems, waitingSince } from './order-confirmation';

describe('Pedidos por confirmar — utilidades', () => {
  const wait = (name: string, extra: any = {}) => ({ name, kitchen_status: 'Por confirmar', ...extra });
  const sent = { name: 'S', kitchen_status: 'Pendiente' };

  it('lista solo los renglones en espera de una orden abierta', () => {
    expect(unconfirmedItems({ status: 'Ingresada', items: [wait('A'), sent] }).map((i) => i.name)).toEqual(['A']);
    expect(unconfirmedItems({ status: 'Preparacion', items: [{ name: 'B', kitchenStatus: 'Por confirmar' }] }).length).toBe(1);
  });

  it('queda vacío en orden cerrada o cancelada, sin orden o sin renglones', () => {
    expect(unconfirmedItems({ status: 'Cerrada', items: [wait('A')] })).toEqual([]);
    expect(unconfirmedItems({ status: 'Cancelada', items: [wait('A')] })).toEqual([]);
    expect(unconfirmedItems(null)).toEqual([]);
    expect(unconfirmedItems({ status: 'Ingresada' })).toEqual([]);
  });

  it('«todo en espera» ignora los anulados y es falso si algo ya se envió', () => {
    const voided = { name: 'V', kitchen_status: 'Cancelado' };
    expect(isWaitingConfirmation({ status: 'Ingresada', items: [wait('A'), voided, { voided: true }] })).toBeTrue();
    expect(isWaitingConfirmation({ status: 'Ingresada', items: [wait('A'), sent] })).toBeFalse();
    expect(isWaitingConfirmation({ status: 'Ingresada', items: [voided] })).toBeFalse();
    expect(isWaitingConfirmation({ status: 'Cerrada', items: [wait('A')] })).toBeFalse();
  });

  it('nombra la mesa sin duplicar «Mesa», y cae al alias o «Sin mesa»', () => {
    expect(orderPlace({ table_name: '4' })).toBe('Mesa 4');
    expect(orderPlace({ table_name: 'Mesa 4' })).toBe('Mesa 4');
    expect(orderPlace({ tableName: 'mesa VIP' })).toBe('mesa VIP');
    expect(orderPlace({ alias: ' JUAN ' })).toBe('JUAN');
    expect(orderPlace({})).toBe('Sin mesa');
  });

  it('toma la espera más antigua y devuelve NaN sin fecha', () => {
    const order = {
      status: 'Ingresada',
      items: [wait('A', { requested_at: '2026-12-28 12:10:00' }), wait('B', { requested_at: '2026-12-28 12:00:00' })],
    };
    expect(waitingSince(order)).toBe(new Date('2026-12-28T12:00:00').getTime());
    expect(waitingSince({ status: 'Ingresada', creation: '2026-12-28 09:00:00', items: [wait('A')] }))
      .toBe(new Date('2026-12-28T09:00:00').getTime());
    expect(waitingSince({ status: 'Ingresada', items: [wait('A')] })).toBeNaN();
    expect(waitingSince({ status: 'Ingresada', items: [sent] })).toBeNaN();
  });

  describe('oculta para Cocina', () => {
    const order = (...statuses: string[]) => ({ items: statuses.map((kitchen_status, i) => ({ name: String(i), kitchen_status })) });

    it('cuando todo espera a Caja, se entregó o está anulado', () => {
      expect(isHiddenFromKitchen(order('Por confirmar', 'Por confirmar'))).toBeTrue();
      expect(isHiddenFromKitchen(order('Entregado', 'Por confirmar'))).toBeTrue();
      expect(isHiddenFromKitchen(order('Cancelado', 'Por confirmar'))).toBeTrue();
      expect(isHiddenFromKitchen({ items: [{ voided: true }, { kitchenStatus: 'Entregado' }] })).toBeTrue();
    });

    it('no, si algo está pendiente, en preparación o listo', () => {
      for (const status of ['Pendiente', 'En preparacion', 'Listo']) {
        expect(isHiddenFromKitchen(order('Entregado', status, 'Por confirmar'))).withContext(status).toBeFalse();
      }
    });

    it('no, si no llegan los renglones', () => {
      expect(isHiddenFromKitchen({})).toBeFalse();
      expect(isHiddenFromKitchen(null)).toBeFalse();
    });
  });
});
