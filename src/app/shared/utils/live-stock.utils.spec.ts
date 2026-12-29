import { applyStockBalances, LiveStock, StockBalance } from './live-stock.utils';

const balance = (item: string, stock: number, variant_of: string | null = null): StockBalance =>
  ({ item, stock, variant_of, warehouse: null });
const simple = (extra: any = {}) =>
  ({ name: 'P-1', controlar_inventario: 1, stock_actual: 5, current_stock: 5, stock: 5, stock_minimo: 2, ...extra }) as any;
const variant = (name: string, stock: number, extra: any = {}) =>
  ({ name, variant_of: 'G', controlar_inventario: 1, stock_actual: stock, ...extra }) as any;

describe('applyStockBalances', () => {
  it('pone el saldo de un producto simple en las dos listas', () => {
    const products = [simple()];
    const flat = [simple()];
    expect(applyStockBalances([balance('P-1', 0)], products, flat)).toBeTrue();
    for (const row of [products[0], flat[0]]) {
      expect(row).toEqual(jasmine.objectContaining({ stock_actual: 0, current_stock: 0, stock: 0, is_out_of_stock: true, is_low_stock: true }));
    }
    applyStockBalances([balance('P-1', 2)], products, flat);
    expect([products[0].is_out_of_stock, products[0].is_low_stock]).toEqual([false, true]);
    applyStockBalances([balance('P-1', 9)], products, flat);
    expect([flat[0].stock, flat[0].is_out_of_stock, flat[0].is_low_stock]).toEqual([9, false, false]);
  });

  it('sin control de stock no queda agotado ni bajo', () => {
    const products = [simple({ controlar_inventario: 0 })];
    applyStockBalances([balance('P-1', 0)], products);
    expect([products[0].is_out_of_stock, products[0].is_low_stock]).toEqual([false, false]);
  });

  it('un producto desconocido (insumo, nuevo) pide releer, sin dejar de aplicar los demás', () => {
    const products = [simple()];
    expect(applyStockBalances([balance('INSUMO', 3), balance('P-1', 1)], products)).toBeFalse();
    expect(products[0].stock_actual).toBe(1);
  });

  it('el agrupador queda sin stock solo cuando ninguna variante tiene, y vuelve al reponer', () => {
    const products = [{ name: 'G', variant_count: 2, has_stock: true } as any];
    const flat = [variant('V-1', 1), variant('V-2', 1)];
    expect(applyStockBalances([balance('V-1', 0, 'G')], products, flat)).toBeTrue();
    expect(products[0].has_stock).toBeTrue();
    expect(applyStockBalances([balance('V-2', 0, 'G')], products, flat)).toBeTrue();
    expect(products[0].has_stock).toBeFalse();
    expect(applyStockBalances([balance('V-1', 3, 'G')], products, flat)).toBeTrue();
    expect(products[0].has_stock).toBeTrue();
    expect(flat[0].stock_actual).toBe(3);
  });

  it('una variante sin control de stock cuenta como disponible', () => {
    const products = [{ name: 'G', variant_count: 2, has_stock: true } as any];
    const flat = [variant('V-1', 1), variant('V-2', 0, { controlar_inventario: 0 })];
    applyStockBalances([balance('V-1', 0, 'G')], products, flat);
    expect(products[0].has_stock).toBeTrue();
  });

  it('una variante nueva, que no está en la lista plana, pide releer', () => {
    const products = [{ name: 'G', variant_count: 1, has_stock: false } as any];
    expect(applyStockBalances([balance('V-NUEVA', 4, 'G')], products, [variant('V-1', 0)])).toBeFalse();
    expect(products[0].has_stock).toBeTrue();
  });

  it('sin lista plana (Facturar): con stock se resuelve, en cero hay que releer', () => {
    const products = [{ name: 'G', variant_count: 2, has_stock: false } as any];
    expect(applyStockBalances([balance('V-1', 4, 'G')], products)).toBeTrue();
    expect(products[0].has_stock).toBeTrue();
    expect(applyStockBalances([balance('V-1', 0, 'G')], products)).toBeFalse();
  });

  it('variante de un agrupador que no está en pantalla pide releer', () => {
    expect(applyStockBalances([balance('V-9', 4, 'OTRO')], [], [])).toBeFalse();
  });
});

describe('LiveStock', () => {
  it('reapply vuelve a poner el último saldo sobre una lectura vieja y readStarted lo olvida', () => {
    const live = new LiveStock();
    expect(live.receive([balance('P-1', 3)], [simple()])).toBeTrue();
    live.receive([balance('P-1', 1)], [simple()]);
    const stale = [simple()];
    live.reapply(stale);
    expect(stale[0].stock_actual).toBe(1);

    live.readStarted();
    const fresh = [simple()];
    live.reapply(fresh);
    expect(fresh[0].stock_actual).toBe(5);
  });
});
