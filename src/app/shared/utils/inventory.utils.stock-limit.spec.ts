import { stockLimitMessage } from './inventory.utils';

describe('stockLimitMessage', () => {
  const dish = (portions: number) => ({ nombre: 'Encebollado', has_recipe: 1, portions_available: portions }) as any;
  const stocked = (overrides: any = {}) =>
    ({ nombre: 'Cola', controlar_inventario: 1, stock_actual: 3, unidad_inventario: 'botella', ...overrides }) as any;

  it('insumo: no se vende', () => {
    expect(stockLimitMessage({ nombre: 'Arroz', is_ingredient: 1 } as any, 2)).toBe('Arroz es un insumo de cocina y no se vende.');
  });

  it('plato sin porciones: agotado por los insumos', () => {
    expect(stockLimitMessage(dish(0))).toBe('Encebollado está agotado: no alcanzan los insumos de su receta.');
    expect(stockLimitMessage(dish(0), 3)).toBe('Encebollado está agotado: no alcanzan los insumos de su receta.');
  });

  it('plato con 1 porción, con y sin unidades en la venta', () => {
    expect(stockLimitMessage(dish(1))).toBe('Solo alcanza para 1 porción de Encebollado.');
    expect(stockLimitMessage(dish(1), 1)).toBe('Solo alcanza para 1 porción de Encebollado y ya llevas 1.');
  });

  it('plato con varias porciones, con y sin unidades en la venta', () => {
    expect(stockLimitMessage(dish(4))).toBe('Solo alcanza para 4 porciones de Encebollado.');
    expect(stockLimitMessage(dish(4), 4)).toBe('Solo alcanza para 4 porciones de Encebollado y ya llevas 4.');
  });

  it('producto agotado y agrupador sin stock', () => {
    expect(stockLimitMessage(stocked({ stock_actual: 0 }))).toBe('Cola está agotado y no se puede agregar.');
    expect(stockLimitMessage({ nombre: 'Camisa', variant_count: 2, has_stock: false } as any))
      .toBe('Camisa está agotado y no se puede agregar.');
  });

  it('stock insuficiente dice lo disponible y lo que ya va en la venta', () => {
    expect(stockLimitMessage(stocked(), 3)).toBe('Stock insuficiente para Cola. Disponible: 3 botella. En venta: 3.');
  });

  it('sin control de stock y sin nombre', () => {
    expect(stockLimitMessage({ nombre: 'Servicio' } as any)).toBe('Servicio no se puede agregar.');
    expect(stockLimitMessage({ name: 'P-9' } as any)).toBe('P-9 no se puede agregar.');
    expect(stockLimitMessage(null)).toBe('Producto no se puede agregar.');
  });
});
