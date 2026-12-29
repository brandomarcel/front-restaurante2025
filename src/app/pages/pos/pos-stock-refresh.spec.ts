import { fakeAsync, tick } from '@angular/core/testing';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { toast } from 'ngx-sonner';

import { PosCajaComponent } from './pos-caja/pos-caja.component';
import { PosMeseroComponent } from './pos-mesero/pos-mesero.component';
import { CartService } from './services/cart.service';
import { StockRefreshService } from './services/stock-refresh.service';

/** Los POS vuelven a leer el stock cuando una venta falla o cuando cambió en otra parte. */
describe('POS — refresco de stock', () => {
  const soda = { name: 'P-1', nombre: 'Cola', precio: 2, tax_value: 0, controlar_inventario: 1, stock_actual: 5 };
  const fail = () => throwError(() => ({ status: 417, error: { message: 'Stock insuficiente' } }));
  let catalog: any[];
  let products: any;
  let watcher: any;
  let remote$: Subject<void>;
  let cart: CartService;
  let orders: any;
  let posSales: any;
  let invoices: any;
  let alert: any;
  const spinner = { show: () => undefined, hide: () => undefined };
  const capabilities: any = {
    isEnabled: () => true, hasPermission: () => true, features: { inventory: true }, activeBusinessId: 'NEG-1',
    getEmissionBlockMessage: () => null, ordersNeedConfirmation: false,
  };

  beforeEach(() => {
    spyOn(toast, 'error');
    spyOn(toast, 'success');
    spyOn(toast, 'info');
    catalog = [soda];
    products = { getAll: jasmine.createSpy('getAll').and.callFake(() => of(catalog)) };
    remote$ = new Subject<void>();
    watcher = {
      changes: jasmine.createSpy('changes').and.callFake(() => remote$),
      isStale: jasmine.createSpy('isStale').and.returnValue(false),
      isNeeded: jasmine.createSpy('isNeeded').and.returnValue(true),
    };
    cart = new CartService();
    orders = { create_order_v2: jasmine.createSpy('order').and.callFake(fail), addItems: jasmine.createSpy('add').and.callFake(fail) };
    posSales = { create: jasmine.createSpy('create').and.callFake(fail), collect: jasmine.createSpy('collect').and.callFake(fail) };
    invoices = { create_and_emit_from_ui_v2: jasmine.createSpy('emit').and.callFake(fail) };
    alert = { confirm: jasmine.createSpy('confirm').and.returnValue(Promise.resolve({ isConfirmed: true })) };
  });

  /** Cada refresco lee la lista agrupada y la plana. */
  const reads = () => products.getAll.calls.count();

  describe('Caja', () => {
    let component: any;

    beforeEach(() => {
      component = new PosCajaComponent(
        {} as any, products, {} as any, {} as any, orders, posSales, invoices, {} as any, spinner as any,
        {} as any, {} as any, cart, alert, capabilities, {} as any, { url: '/dashboard/pos' } as any, watcher
      );
    });

    it('falla crear la orden al cobrar: relee y muestra el saldo real', () => {
      cart.addProduct(soda);
      catalog = [{ ...soda, stock_actual: 0 }];
      component.submitOrder({ estado: 'Nota Venta' });
      expect(reads()).toBe(2);
      expect(component.products[0].stock_actual).toBe(0);
      expect(cart.cart[0].stock_actual).toBe(0);
      expect(cart.cart[0].quantity).toBe(1);
    });

    it('falla «crear orden» sin cobro: relee y conserva el carrito', async () => {
      cart.addProduct(soda);
      component.alias = 'MESA 1';
      await component.saveOrderMesero();
      expect(orders.create_order_v2).toHaveBeenCalled();
      expect(reads()).toBe(2);
      expect(cart.cart.length).toBe(1);
    });

    it('falla guardar la nota, cobrarla o emitir la factura: relee', () => {
      component.submitPosSaleNote({});
      expect(reads()).toBe(2);
      component.activePosSaleNote = { name: 'PSN-1', status: 'Borrador' };
      component.collectPosSaleNote();
      expect(posSales.collect).toHaveBeenCalled();
      expect(reads()).toBe(4);
      component.submitDirectLiteInvoice({});
      expect(reads()).toBe(6);
    });

    it('relee con el aviso de stock y deja de hacerlo al destruirse', () => {
      component.watchStock();
      remote$.next();
      expect(reads()).toBe(2);
      component.ngOnDestroy();
      remote$.next();
      expect(reads()).toBe(2);
    });

    it('con el aviso no relee si no hay nada con stock', () => {
      watcher.isNeeded.and.returnValue(false);
      component.watchStock();
      remote$.next();
      expect(reads()).toBe(0);
    });

    it('un refresco nuevo descarta la lista agrupada del anterior', () => {
      const first = new Subject<any[]>();
      products.getAll.and.returnValues(first, of([]), of([{ ...soda, stock_actual: 1 }]), of([]));
      component.refreshProductsSilently();
      component.refreshProductsSilently();
      first.next([{ ...soda, stock_actual: 99 }]);
      expect(component.products[0].stock_actual).toBe(1);
    });

    it('abrir el cobro relee solo si los datos son viejos', () => {
      component.customer = { name: 'CUST-1' };
      cart.addProduct(soda);
      component.abrirModalPago();
      expect(component.showPaymentModal).toBeTrue();
      expect(reads()).toBe(0);
      watcher.isStale.and.returnValue(true);
      component.abrirModalPago();
      expect(reads()).toBe(2);
      watcher.isNeeded.and.returnValue(false);
      component.abrirModalPago();
      expect(reads()).toBe(2);
    });
  });

  describe('Mesero', () => {
    let component: any;

    beforeEach(() => {
      component = new PosMeseroComponent(
        cart, products, {} as any, orders, spinner as any, alert, { navigate: () => Promise.resolve(true) } as any,
        capabilities, {} as any, {} as any, watcher
      );
    });

    it('falla enviar la comanda: relee y conserva el carrito', async () => {
      cart.addProduct(soda);
      component.alias = 'MESA 1';
      catalog = [{ ...soda, stock_actual: 0 }];
      await component.saveOrderMesero();
      expect(orders.create_order_v2).toHaveBeenCalled();
      expect(reads()).toBe(2);
      expect(cart.cart[0].stock_actual).toBe(0);
      expect(cart.cart.length).toBe(1);
    });

    it('falla agregar productos a la orden: relee', async () => {
      component.addToOrder = 'ORD-1';
      cart.addProduct(soda);
      await component.saveOrderMesero();
      expect(orders.addItems).toHaveBeenCalled();
      expect(reads()).toBe(2);
    });

    it('relee con el aviso de stock, limpia las variantes guardadas y para al destruirse', () => {
      component.productVariantPicker = { clearCache: jasmine.createSpy('clearCache') };
      component.watchStock();
      remote$.next();
      expect(reads()).toBe(2);
      expect(component.productVariantPicker.clearCache).toHaveBeenCalled();
      component.ngOnDestroy();
      remote$.next();
      expect(reads()).toBe(2);
    });
  });

  describe('lecturas superadas', () => {
    const fresh = { ...soda, stock_actual: 0 };

    function build(kind: 'Caja' | 'Mesero'): any {
      return kind === 'Caja'
        ? new PosCajaComponent(
          {} as any, products, {} as any, {} as any, orders, posSales, invoices, {} as any, spinner as any,
          {} as any, {} as any, cart, alert, capabilities, {} as any, { url: '/dashboard/pos' } as any, watcher
        )
        : new PosMeseroComponent(
          cart, products, {} as any, orders, spinner as any, alert, {} as any, capabilities, {} as any, {} as any, watcher
        );
    }

    for (const kind of ['Caja', 'Mesero'] as const) {
      it(`${kind}: la carga inicial lenta no pisa el refresco que respondió antes`, () => {
        const oldGrouped = new Subject<any[]>();
        const oldFlat = new Subject<any[]>();
        products.getAll.and.returnValues(oldGrouped, oldFlat, of([fresh]), of([fresh]));
        const component = build(kind);
        cart.addProduct(soda);

        component.loadProducts();
        component.refreshProductsSilently();
        oldGrouped.next([soda]);
        oldFlat.next([soda]);

        expect(component.products[0].stock_actual).toBe(0);
        expect(component.productsFlat[0].stock_actual).toBe(0);
        expect(cart.cart[0].stock_actual).toBe(0);
      });

      it(`${kind}: al destruirse no aplica las lecturas en curso`, () => {
        const pending = [new Subject<any[]>(), new Subject<any[]>()];
        products.getAll.and.returnValues(...pending);
        const component = build(kind);
        cart.addProduct(soda);

        component.loadProducts();
        component.ngOnDestroy();
        pending.forEach((read) => read.next([fresh]));

        expect(component.products).toEqual([]);
        expect(component.productsFlat).toEqual([]);
        expect(cart.cart[0].stock_actual).toBe(5);
        expect(pending.some((read) => read.observed)).toBeFalse();
      });
    }
  });

  describe('avisos de stock en vivo', () => {
    let socket: any;
    let component: any;
    const notice = (item: string, stock: number) =>
      socket.on.calls.mostRecent().args[1]({ business: 'NEG-1', items: [{ item, warehouse: null, variant_of: null, stock }] });

    beforeEach(() => {
      socket = {
        connect: () => undefined, on: jasmine.createSpy('on'), off: jasmine.createSpy('off'),
        connected$: new BehaviorSubject(true),
      };
      // Cada lectura entrega filas nuevas, como el servidor.
      products.getAll.and.callFake(() => of(catalog.map((p) => ({ ...p }))));
    });

    afterEach(() => component.ngOnDestroy());

    function build(kind: 'Caja' | 'Mesero'): void {
      const live = new StockRefreshService(socket, capabilities);
      component = kind === 'Caja'
        ? new PosCajaComponent(
          {} as any, products, {} as any, {} as any, orders, posSales, invoices, {} as any, spinner as any,
          {} as any, {} as any, cart, alert, capabilities, {} as any, { url: '/dashboard/pos' } as any, live
        )
        : new PosMeseroComponent(
          cart, products, {} as any, orders, spinner as any, alert, {} as any, capabilities, {} as any, {} as any, live
        );
      component.watchStock();
    }

    for (const kind of ['Caja', 'Mesero'] as const) {
      it(`${kind}: el aviso cambia la tarjeta y la línea del carrito sin volver a leer`, fakeAsync(() => {
        build(kind);
        component.loadProducts();
        cart.addProduct(soda);
        notice('P-1', 1);
        tick(3000);
        expect(component.filteredProductList[0].stock_actual).toBe(1);
        expect(component.productsFlat[0].stock_actual).toBe(1);
        expect(cart.cart[0].stock_actual).toBe(1);
        expect(cart.cart[0].quantity).toBe(1);
        expect(cart.canIncrease(cart.cart[0])).toBeFalse();
        expect(reads()).toBe(2);
      }));

      it(`${kind}: el cambio de un insumo desconocido relee`, fakeAsync(() => {
        build(kind);
        component.loadProducts();
        notice('INSUMO', 3);
        tick(1499);
        expect(reads()).toBe(2);
        tick(1);
        expect(reads()).toBe(4);
      }));

      it(`${kind}: un aviso con la lectura en curso no lo pisa la respuesta vieja`, fakeAsync(() => {
        build(kind);
        component.loadProducts();
        cart.addProduct(soda);
        const grouped = new Subject<any[]>();
        const flat = new Subject<any[]>();
        products.getAll.and.returnValues(grouped, flat);
        component.refreshProductsSilently();
        notice('P-1', 1);
        grouped.next([{ ...soda }]);
        flat.next([{ ...soda }]);
        tick(3000);
        expect(component.products[0].stock_actual).toBe(1);
        expect(component.productsFlat[0].stock_actual).toBe(1);
        expect(cart.cart[0].stock_actual).toBe(1);
      }));

      it(`${kind}: al destruirse deja de escuchar`, fakeAsync(() => {
        build(kind);
        const handler = socket.on.calls.mostRecent().args[1];
        component.ngOnDestroy();
        expect(socket.off).toHaveBeenCalledWith('facturada_stock:business:NEG-1', handler);
      }));
    }
  });
});
