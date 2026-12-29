import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { SplitChargeComponent } from '../split-charge/split-charge.component';
import { OrderSplitsTableComponent } from './order-splits-table.component';

describe('OrderSplitsTableComponent — cobrar una subcuenta', () => {
  const methods = [{ name: 'CASH', description: 'Efectivo', codigo: '01' }];
  const split = (name: string, total: number, extra: any = {}): any =>
    ({ name, total, items: [], payments: [{ payment_method: 'Efectivo', payment_code: '01', amount: total }], ...extra });
  let fixture: ComponentFixture<OrderSplitsTableComponent>;
  let emitted: any[];

  beforeEach(() => {
    TestBed.overrideComponent(OrderSplitsTableComponent, {
      set: { imports: [CommonModule, SplitChargeComponent], schemas: [NO_ERRORS_SCHEMA] }
    });
    fixture = TestBed.createComponent(OrderSplitsTableComponent);
    emitted = [];
    fixture.componentInstance.invoiceSplit.subscribe((event) => emitted.push(event));
    set({ splits: [split('SPL-1', 10), split('SPL-2', 5)], paymentMethods: methods, canInvoice: true, canChangeCustomer: true });
  });

  function set(inputs: Record<string, unknown>): void {
    Object.entries(inputs).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
    fixture.detectChanges();
  }
  const el = () => fixture.nativeElement as HTMLElement;
  const panels = () => el().querySelectorAll('app-split-charge');
  const find = (label: RegExp, root: ParentNode = el()) =>
    Array.from(root.querySelectorAll('button')).filter((b) => label.test((b.textContent || '').trim()));
  const press = (button: HTMLButtonElement) => { button.click(); fixture.detectChanges(); };

  it('Cobrar abre y cierra el panel, uno a la vez', () => {
    const [first, second] = find(/^Cobrar \$/);
    expect([first.textContent!.trim(), second.textContent!.trim()]).toEqual(['Cobrar $10.00', 'Cobrar $5.00']);
    press(first);
    expect(panels().length).toBe(1);
    expect(first.getAttribute('aria-expanded')).toBe('true');
    press(second);
    expect(panels().length).toBe(1);
    expect(fixture.componentInstance.chargingSplit).toBe('SPL-2');
    press(second);
    expect(panels().length).toBe(0);
  });

  it('«Cambiar cliente» cierra el cobro y al revés', () => {
    press(find(/^Cobrar \$/)[0]);
    press(find(/^Cambiar cliente/)[1]);
    expect(panels().length).toBe(0);
    expect(el().querySelectorAll('app-pos-customer-picker').length).toBe(1);
    press(find(/^Cobrar \$/)[0]);
    expect(panels().length).toBe(1);
    expect(el().querySelector('app-pos-customer-picker')).toBeNull();
  });

  it('Cancelar del panel lo cierra', () => {
    press(find(/^Cobrar \$/)[0]);
    press(find(/^Cancelar$/)[0]);
    expect(panels().length).toBe(0);
  });

  it('emite la fila y los pagos', () => {
    press(find(/^Cobrar \$/)[1]);
    press(find(/^Cobrar y facturar/)[0]);
    expect(emitted).toEqual([{ row: jasmine.objectContaining({ name: 'SPL-2' }), payments: [{ formas_de_pago: 'CASH', monto: 5 }] }]);
  });

  it('con factura o sin canInvoice no aparece ni el botón ni el panel', () => {
    press(find(/^Cobrar \$/)[0]);
    set({ splits: [split('SPL-1', 10, { lite_invoice: 'FAC-1' }), split('SPL-2', 5)] });
    expect(panels().length).toBe(0);
    expect(find(/^Cobrar \$/).length).toBe(1);
    set({ canInvoice: false });
    expect(find(/^Cobrar/).length).toBe(0);
    fixture.componentInstance.onCharge(split('SPL-2', 5), []);
    expect(emitted).toEqual([]);
  });

  it('mientras se factura esa subcuenta, el botón y el panel quedan bloqueados', () => {
    press(find(/^Cobrar \$/)[0]);
    set({ actionLoadingSplitName: 'SPL-1' });
    expect(find(/^Facturando…$/).every((button) => button.disabled)).toBeTrue();
    fixture.componentInstance.onCharge(split('SPL-1', 10), []);
    expect(emitted).toEqual([]);
  });
});
