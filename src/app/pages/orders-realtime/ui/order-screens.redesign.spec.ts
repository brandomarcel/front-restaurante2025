import { TestBed } from '@angular/core/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faPrint } from '@fortawesome/free-solid-svg-icons';
import { Subject } from 'rxjs';

import { OrderVM, RealtimeOrdersService } from 'src/app/services/realtime-orders.service';
import { OrderCardComponent } from './order-card/order-card.component';
import { OrderKitchenCardComponent } from './order-kitchen-card/order-kitchen-card.component';
import { OrderProgressComponent } from './order-progress/order-progress.component';
import { OrderTableComponent } from './order-table/order-table.component';
import { StageMarkComponent } from './stage-mark/stage-mark.component';

const service = () =>
  new RealtimeOrdersService(null as any, { activate: () => undefined, events$: new Subject(), activeBusiness$: new Subject() } as any);
const dish = (kitchen_status: string, name = '1') => ({ name, item_name: `Plato ${name}`, qty: 1, kitchen_status });
const vm = (items: any[], status = 'Ingresada', minutes = 5, extra: any = {}): OrderVM =>
  service().mapOne({
    name: 'ORD-1',
    status,
    items,
    createdAtISO: new Date(Date.now() - minutes * 60_000).toISOString(),
    ...extra,
  });

const text = (el: Element) => (el.textContent || '').replace(/\s+/g, ' ').trim();
/** Botones de acción (el nombre del pedido también es un botón y no cuenta). */
const actions = (el: HTMLElement, selector: string) =>
  Array.from(el.querySelectorAll(selector)).map((b) => text(b) || b.getAttribute('aria-label') || b.getAttribute('title') || '');

function render<T>(component: new (...args: any[]) => T, inputs: Record<string, unknown>) {
  const fixture = TestBed.createComponent(component);
  Object.entries(inputs).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement, component: fixture.componentInstance };
}

const prepared = () => vm([dish('Listo'), dish('En preparacion', '2')], 'Preparación');
const served = () => vm([dish('Entregado')], 'Lista');
const cancelled = () => vm([dish('Pendiente')], 'Cancelada');
const invoiced = () => vm([dish('Pendiente')], 'Ingresada', 5, { lite_invoice: 'FAC-1' });
const waiting = () => vm([dish('Por confirmar')]);

const cases: [string, () => OrderVM, string[]][] = [
  ['por preparar', () => vm([dish('Pendiente')]), ['Empezar a preparar', 'Cobrar']],
  ['preparando', prepared, ['Marcar listo', 'Cobrar']],
  ['listo', () => vm([dish('Listo')], 'Lista'), ['Entregado', 'Cobrar']],
  ['entregado por cobrar', served, ['Cobrar']],
  ['facturado', invoiced, ['Empezar a preparar', 'Ver orden']],
  ['por confirmar', waiting, ['Revisar y confirmar']],
];

describe('Órdenes — botones de la tabla y la tarjeta por grupo', () => {
  beforeEach(() => TestBed.inject(FaIconLibrary).addIcons(faPrint));

  const table = (order: OrderVM, extra: Record<string, unknown> = {}) =>
    render(OrderTableComponent, { orders: [order], canConfirm: true, now: Date.now(), ...extra });
  const card = (order: OrderVM, extra: Record<string, unknown> = {}) =>
    render(OrderCardComponent, { order, canConfirm: true, now: Date.now(), ...extra });

  cases.forEach(([label, make, expected]) => {
    it(`${label}: ${expected.join(' y ')}`, () => {
      const inTable = actions(table(make()).el, '.col-actions .action-btn');
      const inCard = actions(card(make()).el, '.action:not(.is-icon)');
      expect(inTable).toEqual(expected);
      expect(inCard).toEqual(expected);
    });
  });

  it('cancelado no ofrece cobrar, avanzar ni imprimir', () => {
    expect(actions(table(cancelled()).el, '.col-actions button')).toEqual([]);
    expect(card(cancelled()).el.querySelectorAll('.action').length).toBe(0);
  });

  it('el botón de avance emite el paso que corresponde y «Cobrar» abre la orden', () => {
    const { el, component } = table(prepared());
    const ready = jasmine.createSpy('toLista');
    const go = jasmine.createSpy('goOrder');
    component.toLista.subscribe(ready);
    component.goOrder.subscribe(go);
    el.querySelectorAll<HTMLButtonElement>('.col-actions .action-btn').forEach((button) => button.click());
    expect(ready).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('con un avance en curso el botón queda deshabilitado', () => {
    for (const el of [table(prepared(), { pendingOrderNames: ['ORD-1'] }).el, card(prepared(), { actionPending: true }).el]) {
      const button = Array.from(el.querySelectorAll('button')).find((b) => text(b) === 'Actualizando…')!;
      expect(button.disabled).toBeTrue();
    }
  });

  it('sin permiso de acciones la tabla solo deja «Ver» y la tarjeta ningún botón', () => {
    expect(actions(table(prepared(), { allowActions: false }).el, '.col-actions button')).toEqual(['Ver']);
    expect(card(prepared(), { allowActions: false }).el.querySelectorAll('.action').length).toBe(0);
  });

  it('pinta la espera en rojo solo si está demorada', () => {
    const late = (order: OrderVM) =>
      [table(order).el, card(order).el].map((el) => el.querySelector('.wait')!.classList.contains('is-late'));
    expect(late(vm([dish('Pendiente')], 'Ingresada', 19))).toEqual([false, false]);
    expect(late(vm([dish('Pendiente')], 'Ingresada', 25))).toEqual([true, true]);
    expect(late(vm([dish('Listo')], 'Lista', 25))).toEqual([false, false]);
  });

  it('cerrado muestra la hora en vez de la espera', () => {
    const order = vm([dish('Entregado')], 'Cerrada');
    expect(table(order).el.querySelector('.wait')).toBeNull();
    expect(card(order).el.querySelector('.wait')).toBeNull();
  });

  it('preparando muestra el avance; en otra etapa, lo pedido', () => {
    expect(text(table(prepared()).el)).toContain('1 de 2 platos listos');
    expect(text(card(prepared()).el)).toContain('1 de 2 platos listos');
    expect(text(card(served()).el)).toContain('1 Plato 1');
  });
});

describe('Cocina — comanda', () => {
  const card = (order: OrderVM, extra: Record<string, unknown> = {}) =>
    render(OrderKitchenCardComponent, { order, kitchenStage: 'NEW', ...extra });

  it('marca «Para llevar» y «A domicilio», y nada si se sirve en el local', () => {
    for (const [order_type, label] of [['Para llevar', 'Para llevar'], ['A domicilio', 'A domicilio']]) {
      const chip = card(vm([dish('Pendiente')], 'Ingresada', 5, { order_type })).el.querySelector('.type-chip')!;
      expect(text(chip)).toBe(label);
    }
    expect(card(vm([dish('Pendiente')], 'Ingresada', 5, { order_type: 'Servirse' })).el.querySelector('.type-chip')).toBeNull();
  });

  it('lo entregado no tiene botón, espera ni platos marcables', () => {
    const { el } = card(served(), { kitchenStage: 'READY', delivered: true, allowActions: false });
    expect(el.querySelector('.next')).toBeNull();
    expect(el.querySelector('.wait')).toBeNull();
    expect(el.querySelector('[role="checkbox"]')).toBeNull();
    expect(el.querySelector('article')!.classList).toContain('is-delivered');
  });

  it('lo listo ya no muestra espera y ofrece «Entregado»', () => {
    const { el } = card(vm([dish('Listo')], 'Lista', 40), { kitchenStage: 'READY' });
    expect(el.querySelector('.wait')).toBeNull();
    expect(text(el.querySelector('.next')!)).toBe('Entregado');
  });

  it('los platos solo se tocan preparando y alternan entre listo y preparación', () => {
    expect(card(vm([dish('Pendiente')])).el.querySelector('[role="checkbox"]')).toBeNull();
    expect(card(vm([dish('Listo')], 'Lista'), { kitchenStage: 'READY' }).el.querySelector('[role="checkbox"]')).toBeNull();

    const { el, component } = card(prepared(), { kitchenStage: 'PREP' });
    const sent: string[] = [];
    component.updateItem.subscribe((event) => sent.push(`${event.item.name}:${event.kitchenStatus}`));
    const boxes = el.querySelectorAll<HTMLButtonElement>('[role="checkbox"]');
    expect(Array.from(boxes).map((b) => b.getAttribute('aria-checked'))).toEqual(['true', 'false']);
    boxes.forEach((box) => box.click());
    expect(sent).toEqual(['1:En preparacion', '2:Listo']);
  });

  it('avisa del plato que ya estaba listo en un pedido por preparar', () => {
    const { el } = card(vm([dish('Listo'), dish('Pendiente', '2')]));
    expect(el.querySelectorAll('.dish-state').length).toBe(1);
  });
});

describe('Órdenes — marca de etapa y barra de avance', () => {
  it('la marca lleva la clase de su etapa y queda oculta al lector de pantalla', () => {
    for (const stage of ['CONFIRM', 'NEW', 'PREP', 'READY', 'SERVED', 'CLOSED', 'CANCELLED']) {
      const { el } = render(StageMarkComponent, { stage });
      expect(el.className).toBe(`is-${stage}`);
      expect(el.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('escribe el avance en singular o plural y llena la barra', () => {
    const progress = (items: any[]) => render(OrderProgressComponent, { order: vm(items, 'Preparación') }).el;
    expect(text(progress([dish('En preparacion')]))).toBe('0 de 1 plato listo');
    const half = progress([dish('Listo'), dish('En preparacion', '2')]);
    expect(text(half)).toBe('1 de 2 platos listos');
    expect(half.querySelector<HTMLElement>('i')!.style.width).toBe('50%');
    expect(progress([]).querySelector<HTMLElement>('i')!.style.width).toBe('0%');
  });
});

describe('Órdenes en vivo — tipo de pedido', () => {
  it('mapear dos veces conserva «Para llevar»', () => {
    const realtime = service();
    const once = realtime.mapOne({ name: 'A', status: 'Ingresada', order_type: 'Para llevar', items: [] });
    expect(realtime.mapOne(once).orderType).toBe('Para llevar');
  });
});
