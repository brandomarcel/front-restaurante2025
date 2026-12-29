import { Component, HostListener, Input, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import { CartService } from '../services/cart.service';
import { StockRefreshService } from '../services/stock-refresh.service';
import { LiveStock, StockBalance } from 'src/app/shared/utils/live-stock.utils';
import { LineNoteEditorComponent } from '../ui/line-note-editor.component';
import { ProductsService } from 'src/app/services/products.service';
import { CategoryService } from 'src/app/services/category.service';
import { PrintService } from 'src/app/services/print.service';
import { PrintStationService } from 'src/app/services/print-station.service';
import { OrdersService } from 'src/app/services/orders.service';
import { NgxSpinnerService } from 'ngx-spinner';
import { toast } from 'ngx-sonner';
import { AlertService } from 'src/app/core/services/alert.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize, Subject, Subscription, takeUntil } from 'rxjs';
import { recipePortions, getInventoryUnit, hasInventoryControl, isLowStockProduct, isOutOfStockProduct, stockLimitMessage, toInventoryNumber } from 'src/app/shared/utils/inventory.utils';
import { CompanyCapabilitiesService } from 'src/app/core/services/company-capabilities.service';
import { ProductVariantPickerComponent } from 'src/app/shared/components/product-variant-picker/product-variant-picker.component';
import { ProductSearchModalComponent } from 'src/app/shared/components/product-search-modal/product-search-modal.component';
import { ProductThumbComponent } from 'src/app/shared/components/product-thumb/product-thumb.component';
import { DecimalInputDirective } from 'src/app/shared/directives/decimal-input.directive';

type OrderType = 'Servirse' | 'Llevar' | 'Domicilio';

@Component({
  selector: 'app-pos-mesero',
  standalone: true,
  imports: [CommonModule, FormsModule, ProductVariantPickerComponent, ProductSearchModalComponent, DecimalInputDirective, LineNoteEditorComponent, ProductThumbComponent],
  templateUrl: './pos-mesero.component.html',
  styles: [':host { display: block; height: 100%; min-height: 0; }']
})
export class PosMeseroComponent implements OnInit, OnDestroy {
  @ViewChild('productVariantPicker') productVariantPicker!: ProductVariantPickerComponent;
  @ViewChild(ProductSearchModalComponent) productSearchModal?: ProductSearchModalComponent;
  @Input() selectedTableId = '';
  @Input() selectedTableLabel = '';
  /** Orden abierta a la que se agregan productos; con valor, el POS no crea una orden nueva. */
  @Input() addToOrder = '';

  products: any[] = [];
  /** Solo para la búsqueda avanzada (Ctrl+K): mismo catálogo pero con variantes ya expandidas. Ver `loadProductsFlat`. */
  productsFlat: any[] = [];
  filteredProductList: any[] = [];
  categories: any[] = [];
  selectedCategory = '';

  alias = '';
  searchTerm = '';
  productView: 'all' | 'favorites' = 'all';
  orderType: OrderType = 'Servirse';
  deliveryAddress = '';
  deliveryPhone = '';
  cartExpanded = false;
  isSubmittingOrder = false;
  /** Línea (line_id) cuya nota de cocina se está editando. */
  editingNoteLine: number | null = null;
  isLoadingProducts = false;
  private readonly favoritesStorageKey = 'pos_mesero_favorites_v1';
  private favoriteProductKeys = new Set<string>();
  private readonly destroy$ = new Subject<void>();
  /** Cuándo se leyó el stock por última vez (ms). */
  private stockLoadedAt = 0;
  /** Lecturas en curso: una nueva descarta la anterior para que una respuesta lenta no pise el stock reciente. */
  private catalogRead?: Subscription;
  private flatRead?: Subscription;
  private readonly liveStock = new LiveStock();

  constructor(
    public cartService: CartService,
    private productsService: ProductsService,
    private categoryService: CategoryService,
    private ordersService: OrdersService,
    private spinner: NgxSpinnerService,
    private alertService: AlertService,
    private router: Router,
    private capabilities: CompanyCapabilitiesService,
    private printService: PrintService,
    private printStation: PrintStationService,
    private stockWatcher?: StockRefreshService
  ) {}

  get isAddMode(): boolean {
    return !!this.addToOrder;
  }

  /** Salida del modo agregar: vuelve al detalle de la orden. */
  backToOrder(): void {
    void this.router.navigate(['/dashboard/orders', this.addToOrder]);
  }

  /** Los pedidos de este mesero los confirma Caja (marcado en Usuarios). */
  get needsConfirmation(): boolean {
    return this.capabilities.ordersNeedConfirmation;
  }

  get hasTables(): boolean {
    return this.capabilities.isEnabled('tables');
  }

  /** El menú lateral se oculta dentro del POS: esta es la salida al plano de mesas. */
  goToTables(): void {
    void this.router.navigate(['/dashboard/tables']);
  }

  /** Preferencia visual del POS configurada fuera del frontend; adapta solo presentación, nunca lógica de venta. */
  get isRetailPos(): boolean {
    return this.capabilities.isRetailPos;
  }

  /** Mismos atajos globales que en el POS Cajero: solo F-keys/Escape, nunca teclas que insertan texto. */
  @HostListener('document:keydown', ['$event'])
  handleKeyboardShortcut(event: KeyboardEvent): void {
    if (event.ctrlKey && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.productSearchModal?.open();
      return;
    }
    if (event.ctrlKey || event.altKey || event.metaKey) return;

    switch (event.key) {
      case 'F3':
        event.preventDefault();
        this.productSearchModal?.open();
        break;
      case 'F7':
        event.preventDefault();
        this.toggleCartDetails();
        break;
      case 'F10':
        event.preventDefault();
        if (!this.isSubmittingOrder) void this.saveOrderMesero();
        break;
      case 'Escape':
        if (this.editingNoteLine !== null) { this.cancelNote(); break; }
        if (this.cartExpanded) this.cartExpanded = false;
        break;
    }
  }

  ngOnInit(): void {
    if (this.selectedTableLabel && !this.alias) this.alias = this.selectedTableLabel;
    this.loadFavorites();
    this.loadProducts();
    this.loadCategories();
    this.watchStock();
  }

  ngOnDestroy(): void {
    this.catalogRead?.unsubscribe();
    this.flatRead?.unsubscribe();
    this.destroy$.next();
    this.destroy$.complete();
  }

  get totalItems(): number {
    return this.cartService.cart.reduce((acc, item) => acc + Number(item?.quantity ?? 0), 0);
  }

  get subtotal(): number {
    return this.cartService.subtotal;
  }

  get iva(): number {
    return this.cartService.iva;
  }

  get total(): number {
    return this.cartService.total;
  }

  get currentFiscalLocation(): any | null {
    return this.capabilities.activeFiscalLocation;
  }

  get posTerminalBlockMessage(): string | null {
    return this.capabilities.getPosTerminalBlockMessage();
  }

  get terminalAssignmentLabel(): string {
    return this.currentFiscalLocation?.terminal && this.capabilities.terminalAccessRequired ? 'Asignado a tu usuario' : '';
  }

  fiscalLocationLabel(location: any): string {
    const establishment = location?.establishment;
    const point = location?.emissionPoint;
    const establishmentCode = establishment?.establishment_code || '—';
    const pointCode = point?.emission_point_code || '—';
    return establishment || point ? `${establishmentCode}-${pointCode}` : 'No configurado';
  }

  get visibleProductList(): any[] {
    if (this.productView === 'favorites') {
      return this.filteredProductList.filter((product) => this.isFavorite(product));
    }

    return this.filteredProductList;
  }

  loadProducts(): void {
    this.stockLoadedAt = Date.now();
    this.liveStock.readStarted();
    this.isLoadingProducts = true;
    this.catalogRead?.unsubscribe();
    this.catalogRead = this.productsService.getAll(1).pipe(
      finalize(() => this.isLoadingProducts = false)
    ).subscribe({
      next: (res: any) => {
        this.products = (Array.isArray(res) ? res : (res?.message?.data || [])).filter((p: any) => !p.is_ingredient);
        this.liveStock.reapply(this.products, this.productsFlat);
        this.applyFilters();
      },
      error: (error: any) => {
        const status = Number(error?.status ?? error?.error?.status ?? 0);
        toast.error(status === 403 ? 'No tienes permiso para realizar esta operación.' : 'No se pudieron cargar los productos.');
      }
    });
    this.loadProductsFlat();
  }

  /**
   * Igual que `products`, pero con `flatten_variants=1`: cada variante llega
   * como su propia fila (con su color/talla, precio y stock reales), no el
   * producto agrupador con "Ver variantes". Solo la usa la búsqueda avanzada
   * (Ctrl+K): el grid de tarjetas sigue mostrando agrupadores, sin cambios.
   */
  private loadProductsFlat(): void {
    this.flatRead?.unsubscribe();
    this.flatRead = this.productsService.getAll(1, undefined, 0, '', undefined, undefined, false, true).subscribe({
      next: (res: any) => {
        this.productsFlat = (Array.isArray(res) ? res : (res?.message?.data || [])).filter((p: any) => !p.is_ingredient);
        this.liveStock.reapply(this.products, this.productsFlat);
        // La lista plana trae cada variante: sirve para poner al día lo que ya está en el carrito.
        this.cartService.syncStock(this.productsFlat);
      },
      error: () => undefined
    });
  }

  loadCategories(): void {
    this.categoryService.getAll(1).subscribe({
      next: (res: any) => {
        this.categories = Array.isArray(res) ? res : (res?.message?.data || res?.data || []);
      },
      error: (error: any) => {
        const status = Number(error?.status ?? error?.error?.status ?? 0);
        if (status === 403) toast.error('No tienes permiso para realizar esta operación.');
      }
    });
  }

  clearSearch(): void {
    this.searchTerm = '';
    this.applyFilters();
  }

  onCategorySelected(categoryName: string): void {
    this.selectedCategory = categoryName;
    this.applyFilters();
  }

  setProductView(view: 'all' | 'favorites'): void {
    this.productView = view;
  }

  setOrderType(type: OrderType): void {
    this.orderType = type;
    if (type !== 'Domicilio') {
      this.deliveryAddress = '';
      this.deliveryPhone = '';
    }
  }

  applyFilters(): void {
    const term = this.normalize(this.searchTerm);
    const selectedCat = this.normalize(this.selectedCategory);

    const filtered = (this.products || []).filter((product: any) => {
      const matchCategory = this.productMatchesCategory(product, selectedCat);

      if (!matchCategory) return false;
      if (!term) return true;

      const name = this.normalize(product?.nombre ?? product?.name);
      const desc = this.normalize(product?.description ?? product?.descripcion);
      return name.includes(term) || desc.includes(term);
    });

    this.filteredProductList = filtered
      .map((product: any, index: number) => ({ product, index }))
      .sort((a, b) => {
        const aBlocked = this.canAddProduct(a.product) ? 0 : 1;
        const bBlocked = this.canAddProduct(b.product) ? 0 : 1;
        if (aBlocked !== bBlocked) {
          return aBlocked - bBlocked;
        }

        const aFav = this.isFavorite(a.product) ? 1 : 0;
        const bFav = this.isFavorite(b.product) ? 1 : 0;
        if (bFav !== aFav) {
          return bFav - aFav;
        }
        return a.index - b.index;
      })
      .map((entry) => entry.product);
  }

  /**
   * `open()` del picker decide por sí solo si el producto necesita selección
   * de variante o resuelve directo: nunca se agrega el producto agrupador
   * (sin precio) tal cual al carrito.
   */
  onProductCardClick(product: any): void {
    this.productVariantPicker.open(product);
  }

  onVariantResolved(resolved: any): void {
    this.addProduct(resolved);
  }


  addProduct(product: any): void {
    if (!this.canAddProduct(product)) {
      toast.warning(this.getStockLimitMessage(product));
      return;
    }

    const added = this.cartService.addProduct(product);
    if (!added) {
      toast.warning(this.getStockLimitMessage(product));
      return;
    }

    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(50);
    }
  }

  toggleFavorite(product: any): void {
    const key = this.getProductKey(product);
    if (!key) return;

    if (this.favoriteProductKeys.has(key)) {
      this.favoriteProductKeys.delete(key);
    } else {
      this.favoriteProductKeys.add(key);
    }

    this.persistFavorites();
    this.applyFilters();
  }

  isFavorite(product: any): boolean {
    const key = this.getProductKey(product);
    return !!key && this.favoriteProductKeys.has(key);
  }

  increase(item: any): void {
    if (!this.cartService.increase(item)) {
      toast.warning(this.getStockLimitMessage(item));
    }
  }

  decrease(item: any): void {
    this.cartService.decrease(item);
  }

  remove(item: any): void {
    const index = this.cartService.cart.indexOf(item);
    if (index !== -1) this.cartService.cart.splice(index, 1);
    if (this.editingNoteLine === item?.line_id) this.cancelNote();
  }

  openNote(item: any): void {
    this.editingNoteLine = item.line_id;
  }

  cancelNote(): void {
    this.editingNoteLine = null;
  }


  toggleCartDetails(): void {
    this.cartExpanded = !this.cartExpanded;
  }

  async clearCart(): Promise<void> {
    if (this.cartService.cart.length === 0) return;

    const result = await this.alertService.confirm(
      '¿Vaciar comanda actual?',
      'Confirmación'
    );
    if (!result.isConfirmed) return;

    this.cartService.clear();
    this.cartExpanded = false;
  }

  /** Modo agregar: suma los productos del carrito a la orden abierta, sin tocar lo ya pedido. */
  private async saveAdditions(): Promise<void> {
    const items = this.cartService.cart.map(item => ({
      product: item.name ?? item.nombre,
      qty: item.quantity,
      ...(item.notes ? { notes: item.notes } : {}),
      ...(item.removed_ingredients?.length ? { removed_ingredients: item.removed_ingredients } : {})
    }));
    const result = await this.alertService.confirm('¿Agregar estos productos a la orden?', 'Confirmación');
    if (!result.isConfirmed) return;

    this.isSubmittingOrder = true;
    this.spinner.show();
    this.ordersService.addItems(this.addToOrder, items).pipe(
      finalize(() => {
        this.isSubmittingOrder = false;
        this.spinner.hide();
      })
    ).subscribe({
      next: (response: any) => {
        window.dispatchEvent(new CustomEvent('facturada:restaurant-data-changed'));
        this.cartService.clear();
        if (response?.message?.pending_confirmation) {
          toast.info('Enviado a Caja. Te avisamos cuando lo confirme.');
          this.backToOrder();
          return;
        }
        const canPrint = this.capabilities.hasPermission('billing.create');
        const addedTo = this.addToOrder;
        toast.success('Productos agregados. Cocina ya los ve.', canPrint ? {
          duration: 15000,
          action: {
            label: this.printStation.autoPrintActive ? 'Reimprimir comanda adicional' : 'Imprimir comanda adicional',
            onClick: () => this.printStation.printComanda(addedTo, true, () => this.printStation.openWindow(addedTo, true))
          }
        } : undefined);
        this.backToOrder();
      },
      error: () => this.refreshProductsSilently()
    });
  }

  async saveOrderMesero(): Promise<void> {
    if (this.isSubmittingOrder) return;

    if (this.cartService.cart.length === 0) {
      toast.error(this.isAddMode ? 'Agrega los productos que pidió el cliente.' : 'Agrega productos a la comanda.');
      return;
    }
    if (this.isAddMode) return this.saveAdditions();

    if (!this.alias.trim()) {
      toast.error('Ingresa la mesa o alias.');
      return;
    }

    if (this.orderType === 'Domicilio' && (!this.deliveryAddress.trim() || !this.deliveryPhone.trim())) {
      toast.error('Completa direccion y telefono para domicilio.');
      return;
    }

    const order = {
      table: this.selectedTableId || null,
      alias: this.alias.trim().toUpperCase(),
      estado: 'Nota Venta',
      total: this.cartService.total.toFixed(2),
      type_orden: this.orderType,
      delivery_address: this.deliveryAddress.trim(),
      delivery_phone: this.deliveryPhone.trim(),
      fecha: this.buildEcuadorIsoDate(),
      status: 'Ingresada',
      items: this.cartService.cart.map(item => ({
        product: item.name ?? item.nombre,
        qty: item.quantity,
        rate: item.price,
        discount_percentage: Number(item.discount_percentage || 0),
        discount_amount: Number(item.discount_amount || 0),
        tax_rate: item.tax_value,
        ...(item.notes ? { notes: item.notes } : {}),
    ...(item.removed_ingredients?.length ? { removed_ingredients: item.removed_ingredients } : {})
      })),
    };

    const result = await this.alertService.confirm(
      '¿Desea crear la orden?',
      'Confirmación'
    );

    if (!result.isConfirmed) return;

    this.isSubmittingOrder = true;
    this.spinner.show();

    this.ordersService.create_order_v2(order).pipe(
      finalize(() => {
        this.isSubmittingOrder = false;
        this.spinner.hide();
      })
    ).subscribe({
      next: (response: any) => {
        if (response?.message?.pending_confirmation) toast.info('Pedido enviado a Caja. Te avisamos cuando lo confirme.');
        else toast.success('Orden creada correctamente');
        this.refreshProductsSilently();
        window.dispatchEvent(new CustomEvent('facturada:restaurant-data-changed'));
        this.resetOrderForm();
        // Con mesas configuradas el mesero vuelve al plano para atender la siguiente.
        if (this.capabilities.isEnabled('tables')) {
          void this.router.navigate(['/dashboard/tables']);
        }
      },
      // OrdersService centraliza el mensaje del backend y normaliza HTTP 403.
      // Si fue por stock, la pantalla debe mostrar el que hay de verdad.
      error: () => this.refreshProductsSilently()
    });
  }

  trackByProduct = (_: number, p: any) => p?.name || p?.nombre;
  trackByCart = (_: number, it: any) => it?.line_id ?? `${it?.name || it?.nombre}-${it?.notes || ''}`;

  canAddProduct(product: any): boolean {
    return this.cartService.canAddProduct(product);
  }

  canIncreaseItem(item: any): boolean {
    return this.cartService.canIncrease(item);
  }

  /** Porciones que quedan de un plato con receta (null si no tiene). */
  portionsLeft(product: any): number | null {
    return recipePortions(product);
  }

  hasInventory(product: any): boolean {
    return hasInventoryControl(product);
  }

  isLowStock(product: any): boolean {
    return isLowStockProduct(product);
  }

  isOutOfStock(product: any): boolean {
    return isOutOfStockProduct(product);
  }

  getInventoryLabel(product: any): string {
    if (!this.hasInventory(product)) {
      return 'Sin control';
    }

    return `${toInventoryNumber(product?.stock_actual, 0)} ${getInventoryUnit(product)}`;
  }

  getCartQuantityForProduct(product: any): number {
    return this.cartService.quantityOf(product);
  }

  getStockLimitMessage(product: any): string {
    return stockLimitMessage(product, this.getCartQuantityForProduct(product));
  }

  private buildEcuadorIsoDate(): string {
    const date = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Guayaquil' }));
    return date.toISOString();
  }

  private resetOrderForm(): void {
    this.cartService.clear();
    this.alias = '';
    this.orderType = 'Servirse';
    this.deliveryAddress = '';
    this.deliveryPhone = '';
    this.cartExpanded = false;
  }

  private normalize(txt: any = ''): string {
    return String(txt ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  private getProductCategoryName(p: any): string {
    return String(this.getProductCategoryValues(p)[0] ?? '');
  }

  private productMatchesCategory(product: any, selectedCategory: string): boolean {
    if (!selectedCategory) return true;
    const selected = this.normalize(selectedCategory);
    return this.getProductCategoryValues(product).some((value) => {
      const category = this.normalize(value);
      return !!category && (category === selected || category.includes(selected) || selected.includes(category));
    });
  }

  private getProductCategoryValues(product: any): Array<string | number> {
    const category = product?.category;
    const nested = category && typeof category === 'object'
      ? [category.name, category.category_name, category.nombre]
      : [category];
    return [
      product?.categoria,
      product?.category_name,
      product?.categoria_name,
      product?.item_group,
      product?.item_group_name,
      ...nested
    ].filter((value): value is string | number => value !== null && value !== undefined && value !== '');
  }

  private loadFavorites(): void {
    try {
      const raw = JSON.parse(localStorage.getItem(this.favoritesStorageKey) || '[]');
      if (!Array.isArray(raw)) return;
      this.favoriteProductKeys = new Set(
        raw.map((x: any) => String(x || '').trim()).filter((x: string) => !!x)
      );
    } catch {
      this.favoriteProductKeys = new Set<string>();
    }
  }

  private persistFavorites(): void {
    localStorage.setItem(this.favoritesStorageKey, JSON.stringify(Array.from(this.favoriteProductKeys)));
  }

  private getProductKey(product: any): string {
    return String(product?.name || product?.id || product?.codigo || product?.nombre || '').trim();
  }

  /** Vuelve a leer el stock sin bloquear la pantalla. */
  private refreshProductsSilently(): void {
    // El picker cachea las variantes por producto; sin esto, volver a elegir
    // el mismo producto seguiría mostrando el stock de antes de la venta.
    this.productVariantPicker?.clearCache();
    this.stockLoadedAt = Date.now();
    this.liveStock.readStarted();
    this.catalogRead?.unsubscribe();
    this.catalogRead = this.productsService.getAll(1).subscribe({
      next: (res: any) => {
        this.products = (Array.isArray(res) ? res : (res?.message?.data || [])).filter((p: any) => !p.is_ingredient);
        this.liveStock.reapply(this.products, this.productsFlat);
        this.applyFilters();
      },
      error: () => undefined
    });
    this.loadProductsFlat();
  }

  /** Saldos avisados en vivo (ventas de otro equipo, entradas); relee si no bastan o si los datos son viejos. */
  private watchStock(): void {
    this.stockWatcher?.changes(() => this.stockLoadedAt, (balances) => this.applyLiveStock(balances))
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        if (this.stockWatcher?.isNeeded(this.products)) this.refreshProductsSilently();
      });
  }

  private applyLiveStock(balances: StockBalance[]): boolean {
    const complete = this.liveStock.receive(balances, this.products, this.productsFlat);
    this.productVariantPicker?.clearCache();
    this.cartService.syncStock(this.productsFlat);
    this.applyFilters();
    return complete;
  }
}
