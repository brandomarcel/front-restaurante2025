import { CartService } from './cart.service';

describe('CartService.syncStock', () => {
  let cart: CartService;
  const soda = { name: 'P-1', nombre: 'Cola', precio: 2, tax_value: 15, controlar_inventario: 1, stock_actual: 10, is_out_of_stock: false };
  const dish = { name: 'P-2', nombre: 'Ceviche', precio: 5, tax_value: 0, has_recipe: 1, portions_available: 8 };

  beforeEach(() => {
    cart = new CartService();
    cart.addProduct(soda);
    cart.addProduct(soda);
    cart.addProduct(dish);
    cart.setNote(cart.cart[0], 'sin hielo', true);
    cart.setDiscountPercentage(cart.cart[0], 10);
  });

  const commercial = () => cart.cart.map(({ name, quantity, price, notes, discount_percentage, subtotal, iva, total }) =>
    ({ name, quantity, price, notes, discount_percentage, subtotal, iva, total }));

  it('pone al día stock y porciones de todas las líneas sin tocar lo comercial', () => {
    const before = commercial();
    const totals = [cart.subtotal, cart.iva, cart.total];
    cart.syncStock([
      { ...soda, precio: 99, tax_value: 0, stock_actual: 1, is_out_of_stock: false },
      { ...dish, precio: 77, portions_available: 0 },
    ]);
    expect(commercial()).toEqual(before);
    expect([cart.subtotal, cart.iva, cart.total]).toEqual(totals);
    expect(cart.cart.filter((i) => i.name === 'P-1').map((i) => i.stock_actual)).toEqual([1, 1]);
    expect(cart.cart.find((i) => i.name === 'P-2').portions_available).toBe(0);
    expect(cart.canIncrease(cart.cart[0])).toBeFalse();
  });

  it('el stock en cero del catálogo nuevo se respeta', () => {
    cart.syncStock([{ ...soda, stock_actual: 0, is_out_of_stock: true }]);
    expect(cart.cart[0].stock_actual).toBe(0);
    expect(cart.cart[0].is_out_of_stock).toBeTrue();
  });

  it('ignora productos que no vienen y listas vacías', () => {
    const snapshot = JSON.stringify(cart.cart);
    cart.syncStock([{ name: 'OTRO', stock_actual: 0 }]);
    cart.syncStock([]);
    cart.syncStock(undefined as any);
    expect(JSON.stringify(cart.cart)).toBe(snapshot);
  });
});
