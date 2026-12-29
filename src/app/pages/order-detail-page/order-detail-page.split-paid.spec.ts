import { OrderDetailPageComponent } from './order-detail-page.component';

/** Una orden ya cobrada no se divide. Instancia sin render: solo se evalúan los getters. */
describe('Detalle de orden — dividir cuenta cobrada', () => {
  function build(order: any): OrderDetailPageComponent {
    const capabilities: any = { businessRole: 'Cajero', isEnabled: () => true, hasPermission: () => true };
    const none: any = null;
    const component = new OrderDetailPageComponent(none, none, none, none, none, none, none, none, capabilities, none, none);
    component.order = { name: 'ORD-1', status: 'Ingresada', items: [{ qty: 2 }], ...order };
    return component;
  }

  it('sin pago guardado permite dividir', () => {
    for (const payments of [undefined, []]) {
      const component = build({ payments });
      expect(component.itemsLockedByPayment).toBeFalse();
      expect(component.canOpenSplit).toBeTrue();
    }
  });

  it('con un pago guardado no permite dividir', () => {
    const component = build({ payments: [{ amount: 1 }] });
    expect(component.itemsLockedByPayment).toBeTrue();
    expect(component.canOpenSplit).toBeFalse();
  });

  it('con pago guardado tampoco cuando quedan productos sin asignar en subcuentas', () => {
    const component = build({ payments: [{ amount: 1 }] });
    component.splitsLoaded = true;
    component.splitRemainingItems = [{ remaining_qty: 1 }];
    expect(component.canOpenSplit).toBeFalse();
  });

  it('un pago escrito en pantalla pero no guardado no bloquea', () => {
    const component = build({ payments: [] });
    component.orderPayments = [{ amount: 1 }];
    expect(component.canOpenSplit).toBeTrue();
  });
});
