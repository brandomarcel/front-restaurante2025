import { of } from 'rxjs';
import { toast } from 'ngx-sonner';

import { CartService } from 'src/app/pages/pos/services/cart.service';
import { BarcodeScanInputComponent } from './barcode-scan-input.component';

describe('BarcodeScanInputComponent.scan — por qué no se agrega', () => {
  let cart: CartService;
  let component: BarcodeScanInputComponent;
  let found: any;
  let products: any;

  beforeEach(() => {
    cart = new CartService();
    products = { getProductoByBarcode: jasmine.createSpy('barcode').and.callFake(() => of({ found: true, scanned_code: 'C1', data: found })) };
    component = new BarcodeScanInputComponent(products, cart, { activeBusinessId: 'NEG-1' } as any);
    spyOn(toast, 'error');
  });

  function scan(data: any): void {
    found = data;
    component.value = 'C1';
    component.scan();
  }

  const dish = (portions: number, extra: any = {}) =>
    ({ name: 'D-1', nombre: 'Ceviche', precio: 5, has_recipe: 1, portions_available: portions, ...extra });

  it('insumo', () => {
    scan({ name: 'I-1', nombre: 'Arroz', is_ingredient: 1, can_sell: false });
    expect(toast.error).toHaveBeenCalledWith('Arroz es un insumo de cocina y no se vende.');
    expect(cart.cart.length).toBe(0);
  });

  it('plato sin porciones', () => {
    scan(dish(0, { can_sell: false }));
    expect(toast.error).toHaveBeenCalledWith('Ceviche está agotado: no alcanzan los insumos de su receta.');
    expect(cart.cart.length).toBe(0);
  });

  it('plato cuyo carrito ya llegó al tope', () => {
    scan(dish(2, { can_sell: true }));
    scan(dish(2, { can_sell: true }));
    expect(toast.error).not.toHaveBeenCalled();
    scan(dish(2, { can_sell: true }));
    expect(toast.error).toHaveBeenCalledWith('Solo alcanza para 2 porciones de Ceviche y ya llevas 2.');
    expect(cart.quantityOf({ name: 'D-1' })).toBe(2);
  });

  it('producto agotado', () => {
    scan({ name: 'P-1', nombre: 'Cola', controlar_inventario: 1, stock_actual: 0, can_sell: false });
    expect(toast.error).toHaveBeenCalledWith('Cola está agotado y no se puede agregar.');
    expect(cart.cart.length).toBe(0);
  });

  it('producto normal sí se agrega, sin aviso', () => {
    scan({ name: 'P-2', nombre: 'Pan', precio: 1, controlar_inventario: 1, stock_actual: 4, can_sell: true });
    expect(cart.cart.map((i) => [i.name, i.quantity])).toEqual([['P-2', 1]]);
    expect(toast.error).not.toHaveBeenCalled();
    expect(component.value).toBe('');
    expect(component.scanning).toBeFalse();
  });
});
