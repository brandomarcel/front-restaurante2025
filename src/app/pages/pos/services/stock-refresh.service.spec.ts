import { fakeAsync, tick } from '@angular/core/testing';
import { BehaviorSubject, Subscription } from 'rxjs';

import { STOCK_MAX_AGE_MS, StockRefreshService } from './stock-refresh.service';

const CHANNEL = 'facturada_stock:business:NEG-1';
const row = (item: string, warehouse: string | null = null) => ({ item, warehouse, stock: 1 });

describe('StockRefreshService', () => {
  let socket: any;
  let capabilities: any;
  let service: StockRefreshService;
  let apply: jasmine.Spy;
  let emissions: number;
  let loadedAt: number;
  let subscription: Subscription | undefined;

  beforeEach(() => {
    socket = {
      connect: jasmine.createSpy('connect'), on: jasmine.createSpy('on'), off: jasmine.createSpy('off'),
      connected$: new BehaviorSubject(false),
    };
    capabilities = { activeBusinessId: 'NEG-1', activeWarehouse: null, isEnabled: (key: string) => key === 'inventory' };
    service = new StockRefreshService(socket, capabilities);
    apply = jasmine.createSpy('apply').and.returnValue(true);
    emissions = 0;
    subscription = undefined;
  });

  afterEach(() => subscription?.unsubscribe());

  function listen(): void {
    loadedAt = Date.now();
    subscription = service.changes(() => loadedAt, apply).subscribe(() => emissions++);
  }
  const send = (event: any) => socket.on.calls.mostRecent().args[1](event);
  const message = (items: any, business = 'NEG-1') => ({ business, items });

  it('escucha el canal del negocio y hace off con el mismo handler al desuscribir', () => {
    listen();
    expect(socket.connect).toHaveBeenCalled();
    expect(socket.on).toHaveBeenCalledOnceWith(CHANNEL, jasmine.any(Function));
    const handler = socket.on.calls.mostRecent().args[1];
    subscription!.unsubscribe();
    expect(socket.off).toHaveBeenCalledOnceWith(CHANNEL, handler);
    expect(socket.connected$.observed).toBeFalse();
  });

  it('sin negocio activo no se conecta ni se suscribe', () => {
    capabilities.activeBusinessId = null;
    listen();
    expect(socket.connect).not.toHaveBeenCalled();
    expect(socket.on).not.toHaveBeenCalled();
  });

  it('en inventario Simple entrega solo saldos sin bodega', () => {
    listen();
    send(message([row('A'), row('B', 'BOD-1')]));
    expect(apply).toHaveBeenCalledOnceWith([row('A')]);
  });

  it('con bodega activa entrega solo los suyos; otra bodega no aplica ni emite', fakeAsync(() => {
    capabilities.activeWarehouse = { name: 'BOD-1' };
    apply.and.returnValue(false);
    listen();
    send(message([row('A'), row('B', 'BOD-2')]));
    tick(2000);
    expect(apply).not.toHaveBeenCalled();
    expect(emissions).toBe(0);
    send(message([row('A', 'BOD-1'), row('B', 'BOD-2')]));
    expect(apply).toHaveBeenCalledOnceWith([row('A', 'BOD-1')]);
    tick(1500);
    expect(emissions).toBe(1);
  }));

  it('ignora otro negocio, también si cambió el activo', fakeAsync(() => {
    apply.and.returnValue(false);
    listen();
    send(message([row('A')], 'NEG-2'));
    capabilities.activeBusinessId = 'NEG-2';
    send(message([row('A')]));
    send(message(null));
    tick(2000);
    expect(apply).not.toHaveBeenCalled();
    expect(emissions).toBe(0);
  }));

  it('si los saldos bastan no pide releer', fakeAsync(() => {
    listen();
    send(message([row('A')]));
    tick(5000);
    expect(apply).toHaveBeenCalled();
    expect(emissions).toBe(0);
  }));

  it('si no bastan emite una sola vez, 1,5 s después del último aviso', fakeAsync(() => {
    apply.and.returnValue(false);
    listen();
    send(message([row('A')]));
    tick(500);
    send(message([row('B')]));
    tick(500);
    send(message([row('C')]));
    tick(1499);
    expect(emissions).toBe(0);
    tick(1);
    expect(emissions).toBe(1);
  }));

  it('items null (carga masiva) pide releer sin aplicar', fakeAsync(() => {
    listen();
    send(message(null));
    tick(1500);
    expect(emissions).toBe(1);
    expect(apply).not.toHaveBeenCalled();
  }));

  it('la primera conexión no emite y una reconexión sí', fakeAsync(() => {
    listen();
    socket.connected$.next(true);
    tick(2000);
    expect(emissions).toBe(0);
    socket.connected$.next(false);
    socket.connected$.next(true);
    tick(1500);
    expect(emissions).toBe(1);
  }));

  it('si ya estaba conectado, la siguiente reconexión emite', fakeAsync(() => {
    socket.connected$.next(true);
    listen();
    tick(2000);
    expect(emissions).toBe(0);
    socket.connected$.next(false);
    socket.connected$.next(true);
    tick(1500);
    expect(emissions).toBe(1);
  }));

  it('al volver a la pestaña solo avisa con datos de más de 60 s y visible', () => {
    let hidden = false;
    spyOnProperty(document, 'hidden', 'get').and.callFake(() => hidden);
    listen();
    const back = () => document.dispatchEvent(new Event('visibilitychange'));
    back();
    expect(emissions).toBe(0);
    loadedAt = Date.now() - STOCK_MAX_AGE_MS - 1000;
    hidden = true;
    back();
    expect(emissions).toBe(0);
    hidden = false;
    back();
    expect(emissions).toBe(1);
    subscription!.unsubscribe();
    back();
    expect(emissions).toBe(1);
  });

  it('isStale usa el límite de 60 s', () => {
    spyOn(Date, 'now').and.returnValue(1_000_000);
    expect(service.isStale(1_000_000 - 60_000)).toBeFalse();
    expect(service.isStale(1_000_000 - 60_001)).toBeTrue();
  });

  it('isNeeded pide inventario en el plan y algún producto con stock, receta o variantes', () => {
    const stocked = { controlar_inventario: 1, stock_actual: 1 };
    expect(service.isNeeded([stocked])).toBeTrue();
    expect(service.isNeeded([{ has_recipe: 1, portions_available: 0 }])).toBeTrue();
    expect(service.isNeeded([{ variant_count: 2 }])).toBeTrue();
    expect(service.isNeeded([{ name: 'SERV', controlar_inventario: 0 }])).toBeFalse();
    expect(service.isNeeded([])).toBeFalse();
    expect(service.isNeeded(undefined as any)).toBeFalse();
    capabilities.isEnabled = () => false;
    expect(service.isNeeded([stocked])).toBeFalse();
  });
});
