import { Component, HostListener, OnInit, OnDestroy, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AbstractControl, FormArray, FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { NgSelectModule } from '@ng-select/ng-select';
import { toast } from 'ngx-sonner';
import { NgxSpinnerService } from 'ngx-spinner';
import { catchError, debounceTime, distinctUntilChanged, finalize, of, Subject, Subscription, switchMap, takeUntil } from 'rxjs';

import { AlertService } from '../../core/services/alert.service';
import { CustomersService } from 'src/app/services/customers.service';
import { PaymentsService } from 'src/app/services/payments.service';
import { ProductsService } from 'src/app/services/products.service';
import { PrintService } from 'src/app/services/print.service';
import { environment } from 'src/environments/environment';
import { Product } from '../../core/models/product';
import { InvoicesService } from 'src/app/services/invoices.service';
import { InvoiceCollectionsService } from 'src/app/services/invoice-collections.service';
import { DecimalInputDirective } from 'src/app/shared/directives/decimal-input.directive';
import { UtilsService } from '../../core/services/utils.service';
import { Customer } from 'src/app/core/models/customer';
import { VARIABLE_CONSTANTS } from 'src/app/core/constants/variable.constants';
import { RouterModule } from '@angular/router';
import { canSellProduct, canUseInventoryQuantity, getAvailableStock, getInventoryUnit, hasInventoryControl, isLowStockProduct, isOutOfStockProduct, resolveInventoryLabel, toInventoryNumber } from 'src/app/shared/utils/inventory.utils';
import { AdditionalFieldPayload, normalizeAdditionalFields } from 'src/app/core/models/additional-field';
import { CompanyCapabilitiesService } from 'src/app/core/services/company-capabilities.service';
import { buildMultiplePaymentPayload, findPaymentMethod, getDefaultPaymentValue, isPaymentMethodAlreadySelected, PaymentRow, roundMoney } from 'src/app/shared/utils/payment.utils';
import { LiteEmissionState } from 'src/app/core/utils/lite-invoice-emission';
import { ProductVariantPickerComponent } from 'src/app/shared/components/product-variant-picker/product-variant-picker.component';
import { PosTerminalSwitcherComponent } from 'src/app/shared/components/pos-terminal-switcher/pos-terminal-switcher.component';
import { fiscalSeries } from 'src/app/core/utils/fiscal-setup';
import { clampDiscountAmount, clampDiscountPercentage, computeLineTotals } from 'src/app/shared/utils/line-discount.utils';
import { StockRefreshService } from 'src/app/pages/pos/services/stock-refresh.service';
import { LiveStock, StockBalance } from 'src/app/shared/utils/live-stock.utils';
import { UppercaseInputDirective } from 'src/app/shared/directives/uppercase-input.directive';

type Payment = { name: string; codigo: string; nombre: string; description?: string; };

/** Mismo límite que valida `finalizeInvoice` (USD, IVA incluido). */
const FINAL_CONSUMER_LIMIT = 50;
const FINAL_CONSUMER_IDENTIFICATION = '9999999999999';
type CartItem = {
  name?: string; nombre?: string; description?: string; codigo?: string;
  quantity: number; price: number; discount_percentage: number; discount_amount: number;
  tax?: string | null; tax_value?: number;
  // Calculados por updateCartTotals(); no se editan directamente.
  subtotal_bruto?: number; discount_total?: number; base_imponible?: number; iva?: number; total: number;
};

@Component({
  selector: 'app-invoicing',
  standalone: true,
  imports: [UppercaseInputDirective, CommonModule, FormsModule, ReactiveFormsModule, FontAwesomeModule, NgSelectModule, RouterModule, ProductVariantPickerComponent, PosTerminalSwitcherComponent, DecimalInputDirective],
  templateUrl: './invoicing.component.html',
  styleUrls: ['./invoicing.component.css']
})
export class InvoicingComponent implements OnInit, OnDestroy {
  @ViewChild('productVariantPicker') productVariantPicker!: ProductVariantPickerComponent;
  identificationTypes = VARIABLE_CONSTANTS.IDENTIFICATION_TYPE; // Lista de estados para el dropdown

  // --- Formularios ---
  invoiceForm!: FormGroup;
  customerForm!: FormGroup;

  product: Product | null = null;

  // --- Datos ---
  customers: Customer[] = [];
  products: Product[] = [];
  payments: Payment[] = [];
  paymentRows: PaymentRow[] = [{ method: '', amount: 0 }];

  // --- Estado UI ---
  selectedCustomer: Customer | null = null;
  customerSearchTerm = '';
  isCustomerSearchOpen = false;
  customerSearchLoading = false;
  productSearchTerm = '';
  isProductSearchOpen = false;
  productSuggestions: Product[] = [];
  cartItems: CartItem[] = [];
  /** El usuario ya aceptó perder la factura en curso (cambio de terminal). */
  private reloadConfirmed = false;
  showCustomerModal = false;
  submittedCustomerForm = false;
  ambiente: string = '';
  private subscriptions: Subscription[] = [];
  private readonly customerSearch$ = new Subject<string>();
  private readonly destroy$ = new Subject<void>();
  /** Cuándo se leyó el stock por última vez (ms). */
  private stockLoadedAt = 0;
  /** Lectura en curso: una nueva descarta la anterior para que una respuesta lenta no pise el stock reciente. */
  private catalogRead?: Subscription;
  private readonly liveStock = new LiveStock();

  isEmitting = false;
  isConfirmingEmission = false;
  private lastInvoice?: { name: string; state: LiteEmissionState | null; business: string | null };

  get previousInvoice(): { name: string; state: LiteEmissionState | null; business: string | null } | undefined {
    return this.lastInvoice?.business === this.capabilities.activeBusinessId ? this.lastInvoice : undefined;
  }
  emissionState: LiteEmissionState | null = null;
  emissionMessages: string[] = [];
  /**
   * La petición de emisión falló (el mensaje es del sistema, no del SRI): 'rejected' = el backend la rechazó con una
   * validación (4xx), la factura no se creó; 'unknown' = red, tiempo agotado o 5xx, pudo haberse creado.
   */
  emissionRequestFailure: 'rejected' | 'unknown' | null = null;
  get emissionRequestFailed(): boolean { return this.emissionRequestFailure !== null; }
  emissionInvoiceName = '';
  emissionAccessKey = '';
  emissionAuthorizationNumber = '';
  emissionAuthorizationDatetime = '';
  emissionPostingDate = '';

  get additionalFields(): FormArray {
    return this.invoiceForm.get('additional_fields') as FormArray;
  }

  constructor(
    private customersService: CustomersService,
    private productsService: ProductsService,
    private paymentsService: PaymentsService,
    private printService: PrintService,
    private spinner: NgxSpinnerService,
    private alertService: AlertService,
    private fb: FormBuilder,
    private invoicesService: InvoicesService,
    private collectionsSvc: InvoiceCollectionsService,
    private utilsService: UtilsService,
    private capabilities: CompanyCapabilitiesService,
    private stockWatcher?: StockRefreshService
  ) { }

  ngOnInit(): void {
    // El ambiente de emisión es propiedad del perfil tributario recibido del
    // backend. No reutilizar valores del navegador: pueden pertenecer a otra
    // empresa o a una configuración anterior.
    this.ambiente = this.getLiteEmissionEnvironment() || '';
    this.ensureFiscalSelection();
    this.initializeForms();
    this.initCustomerSearch();
    this.loadInitialData();
    this.watchStock();
  }

  ngOnDestroy(): void {
    this.subscriptions.forEach(sub => sub.unsubscribe());
    this.catalogRead?.unsubscribe();
    this.destroy$.next();
    this.destroy$.complete();
  }

  // ------------------ Inicialización ------------------
  private initializeForms(): void {
    this.customerForm = this.fb.group({
      nombre: ['', Validators.required],
      num_identificacion: ['', [Validators.required, this.identificacionLengthValidator()]],
      tipo_identificacion: ['05 - Cedula', Validators.required],
      correo: ['', [Validators.required, Validators.email]],
      telefono: ['', Validators.required],
      direccion: ['', Validators.required],
    });

    this.invoiceForm = this.fb.group({
      selectedCustomer: [null, Validators.required],
      selectedProduct: [null],
      paymentMethod: ['', Validators.required],
      payment_condition: ['Contado', Validators.required],
      payment_due_date: [''],
      initial_collection_method: [''],
      initial_collection_amount: [0],
      initial_collection_reference: [''],
      initial_collection_notes: [''],
      alias: [''],
      postingDate: [this.utilsService.getSoloFechaEcuador(), Validators.required], // YYYY-MM-DD, Validators.required],
      additional_fields: this.fb.array([]),
      // company: [null, Validators.required], // <-- descomenta si usas el select de compañía
    });

    const sub = this.customerForm.get('tipo_identificacion')?.valueChanges.subscribe(() => {
      this.customerForm.get('num_identificacion')?.reset();
    });
    if (sub) this.subscriptions.push(sub);
  }

  addAdditionalField(field?: Partial<AdditionalFieldPayload>): void {
    this.additionalFields.push(this.fb.group({
      field_name: [field?.field_name || '', [Validators.required, Validators.maxLength(300)]],
      field_value: [field?.field_value || '', [Validators.required, Validators.maxLength(300)]]
    }));
  }

  removeAdditionalField(index: number): void {
    this.additionalFields.removeAt(index);
  }

  private loadInitialData(): void {
    this.loadProducts();
    this.loadPaymentMethods();
  }

  loadProducts(): void {
    this.spinner.show();
    this.readProducts(() => toast.error('Error al cargar la lista de productos.'), () => this.spinner.hide());
  }

  private readProducts(onError: () => void = () => undefined, onEnd: () => void = () => undefined): void {
    this.stockLoadedAt = Date.now();
    this.liveStock.readStarted();
    this.catalogRead?.unsubscribe();
    this.catalogRead = this.productsService.getAll(1).pipe(finalize(onEnd)).subscribe({
      next: (res: any) => {
        const all = (Array.isArray(res) ? res : (res?.message?.data || [])) as Product[];
        this.products = all.filter(p => !(p as any).is_ingredient && ((p as any).isactive === undefined || (p as any).isactive === true || Number((p as any).isactive) === 1));
        this.liveStock.reapply(this.products);
        this.refreshProductSuggestions();
      },
      error: onError
    });
  }

  /** Saldos avisados en vivo (ventas de otra caja, entradas); relee si no bastan o si los datos son viejos. */
  private watchStock(): void {
    this.stockWatcher?.changes(() => this.stockLoadedAt, (balances) => this.applyLiveStock(balances))
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        if (this.stockWatcher?.isNeeded(this.products)) this.refreshProductsAfterInvoice();
      });
  }

  private applyLiveStock(balances: StockBalance[]): boolean {
    this.productVariantPicker?.clearCache();
    return this.liveStock.receive(balances, this.products);
  }

  loadPaymentMethods(): void {
    this.spinner.show();
    this.paymentsService.getAll().subscribe({
      next: (res: any) => {
        this.payments = ((res || []) as Payment[]).map(payment => ({
          ...payment,
          name: payment.name || payment.codigo,
          description: payment.description || payment.nombre || payment.name || payment.codigo
        }));
        this.ensureValidPaymentMethod();
      },
      error: () => toast.error('Error al cargar métodos de pago.'),
      complete: () => this.spinner.hide()
    });

  }

  get defaultPaymentMethodValue(): string {
    return getDefaultPaymentValue(this.payments);
  }

  private ensureValidPaymentMethod(): void {
    const control = this.invoiceForm?.get('paymentMethod');
    if (!control) return;

    const currentValue = String(control.value || '').trim();
    const selected = findPaymentMethod(this.payments, currentValue);
    const normalizedValue = selected?.name || selected?.codigo || this.defaultPaymentMethodValue;

    if (normalizedValue && normalizedValue !== currentValue) {
      control.patchValue(normalizedValue, { emitEvent: false });
    }
    if (!this.paymentRows[0]?.method && normalizedValue) {
      this.paymentRows[0] = { method: normalizedValue, amount: this.total };
    }
  }

  get paymentRowsTotal(): number {
    return roundMoney(this.paymentRows.reduce((total, row) => total + roundMoney(row?.amount), 0));
  }

  get paymentRemaining(): number {
    return roundMoney(this.total - this.paymentRowsTotal);
  }

  get isCreditInvoice(): boolean {
    return this.invoiceForm?.get('payment_condition')?.value === 'Credito';
  }

  get initialCollectionAmount(): number {
    return roundMoney(this.invoiceForm?.get('initial_collection_amount')?.value);
  }

  get estimatedOutstandingAmount(): number {
    return Math.max(0, roundMoney(this.total - this.initialCollectionAmount));
  }

  onPaymentConditionChange(): void {
    const dueDate = this.invoiceForm.get('payment_due_date');
    if (this.isCreditInvoice) {
      dueDate?.setValidators([Validators.required]);
    } else {
      dueDate?.clearValidators();
      this.invoiceForm.patchValue({
        payment_due_date: '', initial_collection_method: '', initial_collection_amount: 0,
        initial_collection_reference: '', initial_collection_notes: ''
      }, { emitEvent: false });
    }
    dueDate?.updateValueAndValidity({ emitEvent: false });
  }

  addPaymentRow(): void {
    const method = this.payments.find((item) => !isPaymentMethodAlreadySelected(this.payments, this.paymentRows, item.name || item.codigo));
    if (!method) {
      toast.warning('No hay más métodos de pago disponibles para agregar.');
      return;
    }
    this.paymentRows.push({
      method: method.name || method.codigo,
      amount: Math.max(0, this.paymentRemaining)
    });
  }

  removePaymentRow(index: number): void {
    if (this.paymentRows.length <= 1) {
      toast.warning('La factura requiere al menos un método de pago.');
      return;
    }
    this.paymentRows.splice(index, 1);
    this.syncSinglePaymentAmount();
  }

  private syncSinglePaymentAmount(): void {
    if (this.paymentRows.length === 1) this.paymentRows[0].amount = this.total;
  }

  completePaymentAmount(index: number): void {
    const row = this.paymentRows[index];
    if (!row?.method || this.paymentRows.length < 2 || this.paymentRemaining <= 0) return;
    row.amount = roundMoney(roundMoney(row.amount) + this.paymentRemaining);
  }

  onPaymentRowMethodChange(index: number): void {
    const row = this.paymentRows[index];
    if (!row) return;
    if (isPaymentMethodAlreadySelected(this.payments, this.paymentRows, row.method, index)) {
      row.method = '';
      toast.warning('Ese método de pago ya fue agregado.');
    }
  }

  // ------------------ Cliente ------------------
  onCustomerSearchChange(term: string): void {
    this.customerSearchTerm = term || '';
    if (this.customerSearchTerm.trim().length < 2) {
      this.customers = [];
      this.customerSearchLoading = false;
    }
    this.isCustomerSearchOpen = this.customerSearchTerm.trim().length >= 2;
    this.customerSearch$.next(this.customerSearchTerm);
  }

  openCustomerSearch(): void {
    this.isCustomerSearchOpen = this.customerSearchTerm.trim().length >= 2;
    if (this.isCustomerSearchOpen && this.customers.length === 0) {
      this.customerSearch$.next(this.customerSearchTerm);
    }
  }

  closeCustomerSearchSoon(): void {
    setTimeout(() => {
      this.isCustomerSearchOpen = false;
    }, 150);
  }

  searchCustomerFromInput(): void {
    const term = this.customerSearchTerm.trim();
    if (!term) {
      toast.warning('Escribe nombre, cedula, RUC, telefono o correo del cliente.');
      return;
    }

    if (this.customers.length === 1) {
      this.selectCustomer(this.customers[0]);
      return;
    }

    const digits = term.replace(/\D/g, '');
    if ((digits.length === 10 || digits.length === 13) && digits === term) {
      this.findCustomerByIdentification(digits);
      return;
    }

    if (this.customers.length > 1) {
      this.isCustomerSearchOpen = true;
      return;
    }

    this.searchCustomerSuggestionsNow(term);
  }

  selectFirstCustomerSuggestion(): void {
    if (this.customers.length) {
      this.selectCustomer(this.customers[0]);
      return;
    }
    this.searchCustomerFromInput();
  }

  selectCustomer(customer: Customer): void {
    this.selectedCustomer = customer;
    this.invoiceForm.patchValue({ selectedCustomer: customer?.name || null });
    this.customerSearchTerm = this.formatCustomerSearchLabel(customer);
    this.customers = [];
    this.isCustomerSearchOpen = false;
  }

  clearSelectedCustomer(): void {
    this.selectedCustomer = null;
    this.customerSearchTerm = '';
    this.customers = [];
    this.isCustomerSearchOpen = false;
    this.invoiceForm.patchValue({ selectedCustomer: null });
  }

  selectFinalConsumer(): void {
    const finalConsumerIdentification = FINAL_CONSUMER_IDENTIFICATION;
    this.customerSearchTerm = finalConsumerIdentification;
    this.findCustomerByIdentification(finalConsumerIdentification);
  }

  openCustomerModalFromSearch(): void {
    const digits = this.customerSearchTerm.trim().replace(/\D/g, '');
    if (digits.length === 10 || digits.length === 13) {
      this.customerForm.patchValue({
        num_identificacion: digits,
        tipo_identificacion: digits.length === 10 ? '05 - Cedula' : '04 - RUC'
      }, { emitEvent: false });
      this.customerForm.get('num_identificacion')?.updateValueAndValidity();
    }
    this.showCustomerModal = true;
    this.isCustomerSearchOpen = false;
  }

  saveCustomer(): void {
    this.submittedCustomerForm = true;
    if (this.customerForm.invalid) {
      toast.error('Formulario de cliente inválido.');
      return;
    }
    this.spinner.show();
    const payload = this.customerForm.getRawValue();
    this.customersService.create(payload)
      .pipe(finalize(() => this.spinner.hide()))
      .subscribe({
        next: (res: any) => {

          const created: Customer = Array.isArray(res) ? res[0] : (res?.data || res?.message?.data || res?.message || res);
          toast.success('Cliente creado exitosamente.');
          this.selectCustomer(created);
          this.closeCustomerModal();
        },
        error: (err) => toast.error(this.getErrorMessage(err) || 'No se pudo crear el cliente.')
      });


  }

  closeCustomerModal(): void {
    this.showCustomerModal = false;
    this.submittedCustomerForm = false;
    this.customerForm.reset({ tipo_identificacion: '05 - Cedula' });
  }

  private searchCustomerSuggestionsNow(term: string): void {
    if (term.trim().length < 2) {
      toast.warning('Escribe al menos 2 caracteres para buscar.');
      return;
    }

    this.customerSearchLoading = true;
    this.customersService.searchClientes(term, 8).pipe(
      finalize(() => this.customerSearchLoading = false),
      catchError(() => of([]))
    ).subscribe((customers: any[]) => {
      this.customers = customers as Customer[];
      if (customers.length === 1) {
        this.selectCustomer(customers[0] as Customer);
        return;
      }
      if (customers.length > 1) {
        this.isCustomerSearchOpen = true;
        return;
      }
      this.isCustomerSearchOpen = true;
      toast.info('No hay coincidencias. Si es cliente nuevo, usa el boton Nuevo.');
    });
  }

  private findCustomerByIdentification(identification: string): void {
    this.spinner.show();
    this.customersService.get_cliente_by_identificacion(identification).pipe(
      finalize(() => this.spinner.hide())
    ).subscribe({
      next: (res: any) => {
        const customer = res?.data || res?.message?.data || (res?.message && typeof res.message === 'object' ? res.message : res) || null;
        if (customer) {
          this.selectCustomer(customer);
          return;
        }
        this.openCustomerCreateFromIdentification(identification);
      },
      error: () => {
        this.openCustomerCreateFromIdentification(identification);
      }
    });
  }

  private initCustomerSearch(): void {
    this.customerSearch$.pipe(
      debounceTime(250),
      distinctUntilChanged(),
      switchMap((term: string) => {
        const query = term.trim();
        if (query.length < 2) {
          return of([]);
        }
        this.customerSearchLoading = true;
        return this.customersService.searchClientes(query, 8).pipe(
          catchError(() => of([])),
          finalize(() => this.customerSearchLoading = false)
        );
      }),
      takeUntil(this.destroy$)
    ).subscribe((customers: any[]) => {
      this.customers = customers as Customer[];
      this.isCustomerSearchOpen = this.customerSearchTerm.trim().length >= 2;
    });
  }

  private openCustomerCreateFromIdentification(identification: string): void {
    this.customerForm.patchValue({
      num_identificacion: identification,
      tipo_identificacion: identification.length === 10 ? '05 - Cedula' : '04 - RUC'
    }, { emitEvent: false });
    this.customerForm.get('num_identificacion')?.updateValueAndValidity();
    this.showCustomerModal = true;
    toast.error('Cliente no encontrado con esa identificacion.');
  }

  private formatCustomerSearchLabel(customer: Partial<Customer> | null | undefined): string {
    const name = customer?.nombre || 'Cliente';
    const identification = customer?.num_identificacion ? ` - ${customer.num_identificacion}` : '';
    return `${name}${identification}`;
  }

  // ------------------ Carrito ------------------
  onProductSearchChange(term: string): void {
    this.productSearchTerm = term || '';
    this.refreshProductSuggestions();
    this.isProductSearchOpen = true;
  }

  openProductSearch(): void {
    this.refreshProductSuggestions();
    this.isProductSearchOpen = true;
  }

  closeProductSearchSoon(): void {
    setTimeout(() => {
      this.isProductSearchOpen = false;
    }, 150);
  }

  selectProductFromSearch(product: Product): void {
    if (!product) return;
    // El producto puede tener variantes (Color/Talla); el selector decide por
    // sí solo si debe pedir atributos o agregar el producto directamente.
    this.productVariantPicker.open(product);
    this.productSearchTerm = '';
    this.isProductSearchOpen = false;
  }

  onVariantResolved(resolved: Product): void {
    this.addProductToCart(resolved);
  }

  selectFirstProductSuggestion(): void {
    const first = this.filteredProductSuggestions[0];
    if (!first) {
      toast.info(this.productSearchTerm.trim() ? 'No hay productos disponibles para agregar.' : 'Escribe o selecciona un producto.');
      return;
    }

    this.selectProductFromSearch(first);
  }

  clearProductSearch(): void {
    this.productSearchTerm = '';
    this.refreshProductSuggestions();
    this.isProductSearchOpen = false;
    this.invoiceForm.patchValue({ selectedProduct: null });
  }

  addProductToCart(productSelection: Product | string | null): void {
    const product = this.resolveProduct(productSelection);
    if (!product) return;
    if (this.isProductBlocked(product)) {
      toast.warning('Este producto esta agotado y no se puede agregar.');
      this.invoiceForm.patchValue({ selectedProduct: null });
      return;
    }

    const existing = this.cartItems.find(ci => ci.name === product.name);
    if (existing) {
      const nextQuantity = this.safeNumber(existing.quantity, 0) + 1;
      if (!canUseInventoryQuantity(product, nextQuantity)) {
        toast.warning(`Stock disponible: ${this.getInventoryLabel(product)}.`);
        this.invoiceForm.patchValue({ selectedProduct: null });
        return;
      }
      existing.quantity = nextQuantity;
    } else {
      if (!canUseInventoryQuantity(product, 1)) {
        toast.warning(`Stock disponible: ${this.getInventoryLabel(product)}.`);
        this.invoiceForm.patchValue({ selectedProduct: null });
        return;
      }
      const price = this.safeMoney(product.precio);
      // Inferir tax_value si no viene
      const inferredTaxValue = product.tax_value ?? (product.tax === 'IVA-15' ? 15 : 0);

      this.cartItems.push({
        name: product.name,
        nombre: product.nombre,
        codigo: product.codigo,
        price,
        quantity: 1,
        discount_percentage: 0,
        discount_amount: 0,
        tax: product.tax ?? product.tax_id ?? null, // sigues mandando el ID al backend
        tax_value: inferredTaxValue,                 // % numérico (0 o 15)
        total: price
      });
    }
    this.updateCartTotals();
    this.invoiceForm.patchValue({ selectedProduct: null });
  }

  removeProductFromCart(index: number): void {
    if (index < 0 || index >= this.cartItems.length) return;
    this.cartItems.splice(index, 1);
    this.updateCartTotals();
  }

  incrementQty(i: number) {
    const it = this.cartItems[i];
    const nextQuantity = this.safeNumber(it.quantity, 0) + 1;
    if (!this.canUseCartQuantity(it, nextQuantity)) {
      toast.warning(`No puedes superar el stock disponible: ${this.getCartStockLabel(it)}.`);
      return;
    }
    it.quantity = nextQuantity;
    this.updateCartTotals();
  }

  decrementQty(i: number) {
    const it = this.cartItems[i];
    it.quantity = Math.max(1, this.safeNumber(it.quantity, 1) - 1);
    this.updateCartTotals();
  }

  onCartQuantityChange(index: number): void {
    const item = this.cartItems[index];
    if (!item) return;

    const requestedQuantity = Math.max(1, this.safeNumber(item.quantity, 1));
    const product = this.getCartProduct(item);

    if (product && !canUseInventoryQuantity(product, requestedQuantity)) {
      const availableStock = Math.max(1, getAvailableStock(product));
      item.quantity = availableStock;
      toast.warning(`Cantidad ajustada al stock disponible: ${this.getInventoryLabel(product)}.`);
    } else {
      item.quantity = requestedQuantity;
    }

    this.updateCartTotals();
  }

  updateCartTotals(): void {
    this.cartItems.forEach(it => {
      const qty = Math.max(1, this.safeNumber(it.quantity, 1));
      const rate = Math.max(0, this.safeMoney(it.price));
      const result = computeLineTotals({
        qty,
        rate,
        discountPercentage: it.discount_percentage,
        discountAmount: it.discount_amount,
        taxRate: this.getTaxPct(it) * 100
      });
      it.quantity = qty;
      it.price = rate;
      it.discount_percentage = clampDiscountPercentage(it.discount_percentage);
      it.discount_amount = clampDiscountAmount(it.discount_amount, result.subtotalBruto - result.discountFromPercentage);
      it.subtotal_bruto = result.subtotalBruto;
      it.discount_total = result.totalDiscount;
      it.base_imponible = result.baseImponible;
      it.iva = result.iva;
      it.total = result.total;
    });
    this.syncSinglePaymentAmount();
  }

  // ------------------ Totales ------------------
  get subtotal(): number {
    return this.round2(this.cartItems.reduce((acc, it) => acc + (it.base_imponible ?? 0), 0));
  }

  get totalDiscount(): number {
    return this.round2(this.cartItems.reduce((acc, it) => acc + (it.discount_total ?? 0), 0));
  }

  get iva(): number {
    return this.round2(this.cartItems.reduce((acc, it) => acc + (it.iva ?? 0), 0));
  }

  get total(): number {
    return this.round2(this.subtotal + this.iva);
  }

  get selectedPosTerminal(): any | null {
    return this.capabilities.activePosTerminal;
  }

  get canSelectFiscalLocation(): boolean {
    return this.capabilities.features.billing === true && !this.capabilities.usesPosTerminalModel;
  }

  get fiscalSelectionLocked(): boolean {
    return this.isEmitting || this.isConfirmingEmission || !!this.emissionInvoiceName;
  }

  get fiscalEstablishments(): any[] {
    return this.capabilities.activeEstablishments.filter(establishment =>
      this.invoicePointsFor(establishment.name).length > 0);
  }

  get selectedEstablishmentId(): string {
    const id = this.capabilities.selectedLiteEstablishment?.name || '';
    return this.fiscalEstablishments.some(item => item.name === id) ? id : '';
  }

  get fiscalEmissionPoints(): any[] {
    return this.invoicePointsFor(this.selectedEstablishmentId);
  }

  get selectedEmissionPointId(): string {
    const id = this.capabilities.selectedLiteEmissionPoint?.name || '';
    return this.fiscalEmissionPoints.some(item => item.name === id) ? id : '';
  }

  private ensureFiscalSelection(): void {
    if (!this.canSelectFiscalLocation) return;
    this.capabilities.restoreLiteDocumentSelection();
    if (!this.selectedEstablishmentId) {
      this.capabilities.clearLiteDocumentSelection();
      if (this.fiscalEstablishments.length === 1) this.selectFiscalEstablishment(this.fiscalEstablishments[0].name);
    } else {
      this.reconcileInvoicePoint();
    }
  }

  selectFiscalEstablishment(name: string): void {
    if (!this.canSelectFiscalLocation || this.fiscalSelectionLocked) return;
    if (name && !this.fiscalEstablishments.some(item => item.name === name)) return;
    this.capabilities.selectLiteEstablishment(name);
    this.reconcileInvoicePoint();
  }

  selectFiscalEmissionPoint(name: string): void {
    if (!this.canSelectFiscalLocation || this.fiscalSelectionLocked) return;
    if (name && !this.fiscalEmissionPoints.some(item => item.name === name)) return;
    this.capabilities.selectLiteEmissionPoint(name);
  }

  get invoiceEnvironment(): string {
    return this.getLiteEmissionEnvironment();
  }

  private invoicePointsFor(establishment: string): any[] {
    const environment = this.getLiteEmissionEnvironment();
    if (!environment) return [];
    return this.capabilities.activeEmissionPointsFor(establishment).filter(point =>
      this.capabilities.hasActiveSequence('Factura', establishment, point.name, environment));
  }

  private reconcileInvoicePoint(): void {
    if (this.selectedEmissionPointId) return;
    this.capabilities.setLiteDocumentSelection(this.selectedEstablishmentId);
    if (this.fiscalEmissionPoints.length === 1) {
      this.capabilities.selectLiteEmissionPoint(this.fiscalEmissionPoints[0].name);
    }
  }

  fiscalOptionLabel(record: any, kind: 'establishment' | 'emission_point'): string {
    const code = record?.[`${kind}_code`] || record?.name || '—';
    const name = record?.[`${kind}_name`];
    return name ? `${code} · ${name}` : String(code);
  }

  get selectedFiscalEstablishment(): any | null {
    return this.fiscalEstablishments.find(item => item.name === this.selectedEstablishmentId) || null;
  }

  get selectedFiscalEmissionPoint(): any | null {
    return this.fiscalEmissionPoints.find(item => item.name === this.selectedEmissionPointId) || null;
  }

  /** "001-002" cuando la ubicación está completa; vacío mientras falte elegir. */
  get selectedFiscalSeries(): string {
    const establishment = this.selectedFiscalEstablishment;
    const point = this.selectedFiscalEmissionPoint;
    if (!establishment || !point) return '';
    return fiscalSeries(establishment.establishment_code, point.emission_point_code);
  }

  /** Hay más de una opción en algún nivel: el usuario tiene algo que decidir. */
  get fiscalChoiceAvailable(): boolean {
    return this.fiscalEstablishments.length > 1 || this.fiscalEmissionPoints.length > 1;
  }

  /** Ningún establecimiento tiene secuencia de factura para el ambiente actual. */
  get noFiscalOptions(): boolean {
    return this.canSelectFiscalLocation && this.fiscalEstablishments.length === 0;
  }

  get canConfigureFiscal(): boolean {
    return this.capabilities.hasPermission('*') || this.capabilities.hasPermission('business.settings.manage');
  }

  get currentFiscalLocation(): any | null {
    return this.capabilities.activeFiscalLocation;
  }

  get posTerminalBlockMessage(): string | null {
    return this.capabilities.getPosTerminalBlockMessage();
  }

  fiscalEstablishmentLabel(location: any): string {
    const establishment = location?.establishment;
    if (!establishment) return 'No configurado';
    return String(establishment?.establishment_code || '—');
  }

  fiscalEmissionPointLabel(location: any): string {
    const point = location?.emissionPoint;
    if (!point) return 'No configurado';
    return String(point?.emission_point_code || '—');
  }


  // ------------------ Factura ------------------
  finalizeInvoice(): void {
    const planBlockMessage = this.invoicePlanBlockMessage;
    if (planBlockMessage) {
      toast.error(planBlockMessage);
      return;
    }
    if (this.isEmitting || this.isConfirmingEmission || this.emissionInvoiceName) {
      toast.info('Esta factura ya fue enviada. Usa las acciones de estado o reintento.');
      return;
    }

    if (this.invoiceForm.invalid) {
      this.invoiceForm.markAllAsTouched();
      toast.error('Selecciona un cliente y verifica los campos.');
      return;
    }
    if (this.cartItems.length === 0) {
      toast.error('Agrega al menos un producto a la factura.');
      return;
    }
    const emissionEnvironment = this.getLiteEmissionEnvironment();
    let liteDocumentConfiguration: ReturnType<CompanyCapabilitiesService['getLiteDocumentConfiguration']> = null;
    // Restaurante nuevo y Lite comparten la infraestructura tributaria cuando
    // billing está habilitado; no depende únicamente del nombre del modo.
    const usesFacturadaInfrastructure = this.capabilities.isLiteMode || this.capabilities.features.billing === true;
    if (usesFacturadaInfrastructure) {
      const terminalBlockMessage = this.capabilities.getPosTerminalBlockMessage();
      if (terminalBlockMessage) {
        toast.error(terminalBlockMessage);
        return;
      }
      if (!this.capabilities.isEnabled('direct_invoice')) {
        toast.error('La facturación no está habilitada para este negocio.');
        return;
      }
      if (!this.capabilities.hasPermission('billing.create')) {
        toast.error('No tiene permisos para emitir facturas.');
        return;
      }
      if (!emissionEnvironment) {
        toast.error('No se pudo determinar el ambiente de emisión.');
        return;
      }
      liteDocumentConfiguration = this.capabilities.getLiteDocumentConfiguration('Factura', emissionEnvironment);
      if (!liteDocumentConfiguration) {
        if (!this.capabilities.selectedLiteEstablishment) {
          toast.error(this.fiscalEstablishments.length ? 'Selecciona el establecimiento donde vas a facturar.' : 'Configure un establecimiento activo antes de emitir.');
        } else if (!this.capabilities.selectedLiteEmissionPoint) {
          toast.error(this.fiscalEmissionPoints.length ? 'Selecciona un punto de emisión para el establecimiento elegido.' : 'Configure un punto de emisión activo para el establecimiento seleccionado.');
        } else {
          toast.error('No existe una secuencia activa para esta combinación de establecimiento, punto de emisión y ambiente.');
        }
        return;
      }
    }
    const stockBlockedItem = this.cartItems.find(item => !this.canUseCartQuantity(item, this.safeNumber(item.quantity, 1)));
    if (stockBlockedItem) {
      toast.error(`Stock insuficiente para ${stockBlockedItem.nombre || stockBlockedItem.description}. Disponible: ${this.getCartStockLabel(stockBlockedItem)}.`);
      return;
    }

    const UMBRAL_CONSUMIDOR_FINAL = FINAL_CONSUMER_LIMIT;
    const selectedCustomer = this.selectedCustomer as any;
    const identificationType = String(
      selectedCustomer?.tipo_identificacion ??
      selectedCustomer?.identification_type ??
      selectedCustomer?.tipoIdentificacion ?? ''
    ).trim().toLocaleLowerCase();
    const identificationNumber = String(
      selectedCustomer?.num_identificacion ??
      selectedCustomer?.identification_number ??
      selectedCustomer?.cedula_ruc ?? ''
    ).trim();
    const isConsumidorFinal = identificationType === 'consumidor final' ||
      identificationType.includes('consumidor final') ||
      identificationNumber === '9999999999999';
    const total = Number(this.total);
    if (isConsumidorFinal && total > UMBRAL_CONSUMIDOR_FINAL) {
      toast.error('No se puede emitir una factura a CONSUMIDOR FINAL por un valor superior a USD 50 IVA incluido. Seleccione un cliente identificado.');
      return;
    }

    const customerName: string = this.invoiceForm.get('selectedCustomer')?.value;
    // En una sola forma el total se completa automáticamente. Para pagos
    // combinados cada fila debe cuadrar con el total de la factura.
    if (this.paymentRows.length === 1) this.paymentRows[0].amount = total;
    const paymentResult = buildMultiplePaymentPayload(this.payments, this.paymentRows, total);
    if (paymentResult.error) {
      toast.error(paymentResult.error);
      return;
    }

    const paymentCondition = this.isCreditInvoice ? 'Credito' : 'Contado';
    const dueDate = String(this.invoiceForm.get('payment_due_date')?.value || '').trim();
    let initialCollection: any = undefined;
    if (paymentCondition === 'Credito') {
      if (!dueDate) {
        toast.error('Indica la fecha de vencimiento para la factura a crédito.');
        return;
      }
      const initialAmount = this.initialCollectionAmount;
      const initialMethodValue = String(this.invoiceForm.get('initial_collection_method')?.value || '').trim();
      if (initialAmount < 0) {
        toast.error('El abono inicial no puede ser negativo.');
        return;
      }
      if ((initialAmount > 0 && !initialMethodValue) || (initialMethodValue && initialAmount <= 0)) {
        toast.error('El abono inicial requiere método de pago y monto mayor a cero.');
        return;
      }
      if (initialAmount > total) {
        toast.error('El abono inicial no puede ser mayor al total de la factura.');
        return;
      }
      if (initialAmount > 0) {
        const method = findPaymentMethod(this.payments, initialMethodValue);
        if (!method) {
          toast.error('Selecciona un método válido para el abono inicial.');
          return;
        }
        initialCollection = {
          payment_method: method.name || initialMethodValue,
          payment_code: method.codigo || (method as any).payment_code || (method as any).forma_pago || '',
          amount: initialAmount,
          reference: String(this.invoiceForm.get('initial_collection_reference')?.value || '').trim(),
          notes: String(this.invoiceForm.get('initial_collection_notes')?.value || '').trim()
        };
      }
    }

    // payload para SalesInvoice
    const payload = {
      customer: customerName,
      total: total,
      ...(liteDocumentConfiguration ? {
        business: liteDocumentConfiguration.business,
        environment: liteDocumentConfiguration.environment,
        ...(this.capabilities.activePosTerminal?.name
          ? { pos_terminal: this.capabilities.activePosTerminal.name }
          : {
              establishment: liteDocumentConfiguration.establishment.name,
              emission_point: liteDocumentConfiguration.emissionPoint.name,
              establishment_code: liteDocumentConfiguration.establishment.establishment_code,
              emission_point_code: liteDocumentConfiguration.emissionPoint.emission_point_code
            })
      } : {}),
      items: this.cartItems.map(it => ({
        // `it.name` es el identificador único del registro ya resuelto (el
        // producto simple o la variante elegida); `it.codigo` es su código
        // legible (item_code). Nunca se envía el producto principal aquí:
        // el carrito solo contiene lo que el selector de variantes resolvió.
        item: it.name || 'ADHOC',
        item_code: it.codigo || it.name || 'ADHOC',
        item_name: it.nombre || it.description,
        qty: it.quantity,
        rate: this.round2(it.price),
        discount_percentage: Number(it.discount_percentage || 0),
        discount_amount: Number(it.discount_amount || 0),
        tax_rate: Number.isFinite(it.tax_value as number)
          ? (it.tax_value as number)
          : (it.tax === 'IVA-15' ? 15 : 0)
      })),
      payments: paymentResult.payments,
      payment_condition: paymentCondition,
      ...(paymentCondition === 'Credito' ? { payment_due_date: dueDate } : {}),
      ...(initialCollection ? { initial_collection: initialCollection } : {}),
      auto_queue: true, // 👈 firma+envío por el microservicio
      additional_fields: this.canUseAdditionalFields ? normalizeAdditionalFields(this.additionalFields.getRawValue()) : []
    };

    const business = this.capabilities.activeBusinessId;
    this.isConfirmingEmission = true;
    const confirmationMessage = `Vas a emitir una factura por $${total.toFixed(2)} para ${this.selectedCustomer?.nombre || customerName}.`;
    this.alertService.confirm(confirmationMessage, 'Confirmar emisión de factura')
      .then(result => {
        if (!result.isConfirmed) return;
        if (business !== this.capabilities.activeBusinessId) {
          toast.error('La empresa cambió. Revisa la factura antes de emitir.');
          return;
        }

        const submitInvoice = () => {
          this.isEmitting = true;
          this.spinner.show();
          this.invoicesService.create_and_emit_from_ui_v2(payload)
            .pipe(finalize(() => {
              this.spinner.hide();
              this.isEmitting = false;
            }))
            .subscribe({
            next: (res) => {
              this.emissionState = res?.state || null;
              this.emissionRequestFailure = null;
              this.emissionMessages = Array.isArray(res?.messages) ? res.messages : [];
              this.emissionInvoiceName = String(res?.invoiceName || this.extractInvoiceName(res) || '').trim();
              this.emissionAccessKey = String(res?.accessKey || res?.emission?.access_key || '').trim();
              this.emissionAuthorizationNumber = String(res?.authorizationNumber || res?.emission?.authorization_number || '').trim();
              this.emissionAuthorizationDatetime = String(res?.authorizationDatetime || res?.emission?.authorization_datetime || '').trim();
              this.emissionPostingDate = String(
                res?.data?.posting_date ?? res?.data?.electronic?.issue_date ?? ''
              ).trim();

              // El stock se descuenta al crear el comprobante, no al
              // autorizarlo: la autorización del SRI es un trámite legal
              // aparte. Se refresca apenas hay un documento creado, igual
              // que en el POS, y no solo cuando ya quedó autorizado.
              if (this.emissionInvoiceName) {
                this.refreshProductsAfterInvoice();
                window.dispatchEvent(new CustomEvent('facturada:restaurant-data-changed'));
              }

              if (this.emissionState === 'AUTHORIZED') {
                toast.success('Factura autorizada por el SRI.');
                const inv = this.emissionInvoiceName;
                this.alertService.confirm(`Factura ${inv || ''} autorizada.`, '¿Deseas imprimir el RIDE?', 'success')
                  .then(printResult => {
                    if (printResult.isConfirmed && inv) this.printInvoice(inv, 'ride');
                    if (this.emissionInvoiceName === inv) this.clearInvoiceForm();
                  });
              } else if (this.emissionState === 'PROCESSING') {
                toast.info('Comprobante recibido. Autorización pendiente.');
              } else if (this.emissionState === 'REJECTED') {
                toast.error(this.emissionMessages.join(' ') || 'El comprobante fue rechazado por el SRI.');
              } else {
                toast.error(this.emissionMessages.join(' ') || 'No se pudo completar el envío.');
              }

            },
            error: (err) => this.handleEmissionError(err)
            });
        };

        // El efectivo se valida contra la apertura del usuario antes de
        // enviar el abono inicial. Transferencias/tarjetas se asocian a la
        // apertura si existe; no requieren bloquear la emisión.
        if (initialCollection?.payment_code === '01') {
          this.isEmitting = true;
          this.collectionsSvc.getCurrentCashOpening().subscribe({
            next: () => {
              if (business !== this.capabilities.activeBusinessId) {
                this.isEmitting = false;
                toast.error('La empresa cambió. Revisa la factura antes de emitir.');
                return;
              }
              submitInvoice();
            },
            error: (error: any) => {
              this.isEmitting = false;
              toast.error(this.collectionCashError(error));
            }
          });
          return;
        }
        submitInvoice();
      }).finally(() => this.isConfirmingEmission = false);
  }

  private collectionCashError(error: any): string {
    if (error?.status === 403) return 'No tienes permiso para usar una caja para este abono.';
    return String(error?.error?.message?.message || error?.error?.message || error?.message || 'Debe abrir caja antes de registrar un abono inicial en efectivo.');
  }

  get canEmitInvoice(): boolean {
    return !this.invoicePlanBlockMessage
      && !this.isEmitting
      && !this.isConfirmingEmission
      && !this.emissionInvoiceName;
  }

  /** Mismo control de emisión que el POS (permiso, plan, firma, configuración y cupo). */
  get invoicePlanBlockMessage(): string | null {
    return this.capabilities.getEmissionBlockMessage({ feature: 'direct_invoice' });
  }

  get canUseAdditionalFields(): boolean {
    return this.capabilities.isEnabled('additional_fields');
  }

  /**
   * Siempre navega directo a la URL que genera Frappe (`getFacturaPdf`/
   * `getSalesInvoiceTicket`), nunca a un blob traído por Angular: abrir el
   * popup dentro del callback async de una descarga se dispara fuera del
   * gesto de clic del usuario y el navegador puede bloquearlo.
   */
  private printInvoice(invoiceId: string, format: 'ride' | 'ticket' = 'ride'): void {
    if (!invoiceId) return;
    const invoicePath = format === 'ride'
      ? this.printService.getFacturaPdf(invoiceId)
      : this.printService.getSalesInvoiceTicket(invoiceId);
    // `getFacturaPdf`/`getSalesInvoiceTicket` devuelven una ruta relativa al
    // sitio de Frappe (`environment.URL`), no al origen de esta SPA: hay que
    // anteponerlo explícitamente, igual que `openPrintWindow` en el POS.
    window.open(`${environment.URL}${invoicePath}`, '_blank', 'noopener=yes,noreferrer=yes');
  }

  printRide(): void {
    if (this.emissionState !== 'AUTHORIZED' || !this.emissionInvoiceName) {
      toast.info('El RIDE oficial estará disponible cuando la factura sea autorizada.');
      return;
    }
    this.printInvoice(this.emissionInvoiceName, 'ride');
  }

  printTicket(): void {
    if (!this.emissionInvoiceName) return;
    this.printInvoice(this.emissionInvoiceName, 'ticket');
  }

  private handleEmissionError(err: any): void {
    const message = this.getErrorMessage(err);
    this.emissionState = 'ERROR';
    const status = Number(err?.status) || 0;
    this.emissionRequestFailure = status >= 400 && status < 500 ? 'rejected' : 'unknown';
    this.emissionMessages = [message];
    toast.error(message);
    // Un rechazo por stock significa que otra venta se llevó el producto: se muestra el saldo real.
    this.refreshProductsAfterInvoice();
  }

  startNewInvoice(): void {
    if (this.isEmitting || this.isConfirmingEmission || !this.emissionInvoiceName) return;
    this.clearInvoiceForm();
  }

  private clearInvoiceForm(): void {
    if (this.emissionInvoiceName) {
      this.lastInvoice = { name: this.emissionInvoiceName, state: this.emissionState, business: this.capabilities.activeBusinessId };
    }
    this.additionalFields.clear();
    this.invoiceForm.reset({
      paymentMethod: this.defaultPaymentMethodValue, selectedCustomer: null, selectedProduct: null,
      payment_condition: 'Contado', payment_due_date: '', initial_collection_method: '',
      initial_collection_amount: 0, initial_collection_reference: '', initial_collection_notes: '',
      alias: '', postingDate: this.utilsService.getSoloFechaEcuador()
    });
    this.onPaymentConditionChange();
    this.paymentRows = [{ method: this.defaultPaymentMethodValue, amount: 0 }];
    this.cartItems = [];
    this.productSearchTerm = '';
    this.productSuggestions = [];
    this.isProductSearchOpen = false;
    this.clearSelectedCustomer();
    this.emissionState = null;
    this.emissionRequestFailure = null;
    this.emissionMessages = [];
    this.emissionInvoiceName = '';
    this.emissionAccessKey = '';
    this.emissionAuthorizationNumber = '';
    this.emissionAuthorizationDatetime = '';
    this.emissionPostingDate = '';
  }

  private refreshProductsAfterInvoice(): void {
    // El picker cachea las variantes por producto; sin esto, volver a elegir
    // el mismo producto seguiría mostrando el stock de antes de la venta.
    this.productVariantPicker?.clearCache();
    this.readProducts();
  }

  // ------------------ Ayudas de la vista ------------------

  /** Esc cierra el alta de cliente sin perder la factura en curso. */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.showCustomerModal) this.closeCustomerModal();
  }

  /** Hay una factura a medio armar que se perdería al recargar. */
  get hasInvoiceInProgress(): boolean {
    return this.cartItems.length > 0 && !this.emissionInvoiceName;
  }

  /** Cambiar de terminal recarga la página: confirmar si se perdería la factura en curso. */
  readonly confirmTerminalChange = async (): Promise<boolean> => {
    if (!this.hasInvoiceInProgress) return true;
    const result = await this.alertService.confirm(
      'La pantalla se recarga con la serie y la bodega de la otra terminal, y se pierde la factura que estás armando.',
      'Cambiar de terminal'
    );
    if (result.isConfirmed) this.reloadConfirmed = true;
    return result.isConfirmed;
  };

  /** Aviso del navegador al recargar o cerrar con una factura a medio armar (p. ej. terminal cambiada desde la barra superior). */
  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (!this.hasInvoiceInProgress || this.reloadConfirmed) return;
    event.preventDefault();
    event.returnValue = '';
  }

  get isFinalConsumerSelected(): boolean {
    const customer = this.selectedCustomer as any;
    if (!customer) return false;
    const type = String(customer?.tipo_identificacion ?? customer?.identification_type ?? '').toLocaleLowerCase();
    const id = String(customer?.num_identificacion ?? customer?.identification_number ?? '').trim();
    return type.includes('consumidor final') || id === FINAL_CONSUMER_IDENTIFICATION;
  }

  /** Aviso anticipado de la regla que `finalizeInvoice` hace cumplir. */
  get finalConsumerOverLimit(): boolean {
    return this.isFinalConsumerSelected && this.total > FINAL_CONSUMER_LIMIT;
  }

  get finalConsumerLimit(): number {
    return FINAL_CONSUMER_LIMIT;
  }

  get cartUnits(): number {
    return this.cartItems.reduce((total, item) => total + this.safeNumber(item.quantity, 0), 0);
  }

  get needsFiscalLocation(): boolean {
    return this.canSelectFiscalLocation && !this.selectedEmissionPointId;
  }

  /**
   * Por qué todavía no se puede emitir, en lenguaje del usuario. Refleja las
   * mismas condiciones que deshabilitan el botón y las que `finalizeInvoice`
   * valida al enviar; no agrega reglas nuevas.
   */
  get blockingReasons(): string[] {
    if (this.emissionInvoiceName || this.isEmitting || this.isConfirmingEmission) return [];
    const reasons: string[] = [];
    if (this.invoicePlanBlockMessage) reasons.push(this.invoicePlanBlockMessage);
    if (!this.capabilities.hasPermission('billing.create')) reasons.push('Tu usuario no tiene permiso para emitir facturas.');
    if (this.posTerminalBlockMessage) reasons.push(this.posTerminalBlockMessage);
    if (this.needsFiscalLocation) reasons.push('Elige el establecimiento y el punto de emisión.');
    if (!this.invoiceForm?.get('selectedCustomer')?.value) reasons.push('Elige el cliente.');
    if (!this.cartItems.length) reasons.push('Agrega al menos un producto.');
    if (this.finalConsumerOverLimit) reasons.push(`Consumidor Final solo hasta $${FINAL_CONSUMER_LIMIT}: identifica al cliente.`);
    if (this.isCreditInvoice && !this.invoiceForm.get('payment_due_date')?.value) reasons.push('Indica la fecha de vencimiento del crédito.');
    if (!this.invoiceForm?.get('paymentMethod')?.value) reasons.push('No hay formas de pago disponibles.');
    if (this.cartItems.length && this.paymentRemaining !== 0) {
      reasons.push(this.paymentRemaining > 0
        ? `Falta asignar $${this.paymentRemaining.toFixed(2)} en las formas de pago.`
        : `Las formas de pago superan el total por $${(-this.paymentRemaining).toFixed(2)}.`);
    }
    return reasons;
  }

  get emissionStateTitle(): string {
    switch (this.emissionState) {
      case 'AUTHORIZED': return 'Factura autorizada por el SRI';
      case 'PROCESSING': return 'Factura enviada. Autorización pendiente';
      case 'REJECTED': return 'El SRI rechazó el comprobante';
      case 'PROVIDER_ERROR': return 'No se pudo completar el envío';
      default: return this.emissionRequestFailed ? 'No se pudo emitir la factura' : 'Error al emitir la factura';
    }
  }

  /**
   * Solo los estados que vienen de la respuesta del SRI llevan «Mensajes del SRI». Un ERROR puede ser una
   * validación del sistema (permiso, terminal, datos) que nunca llegó al SRI.
   */
  get emissionMessagesLabel(): string {
    return this.emissionState === 'ERROR' ? 'Detalle' : 'Mensajes del SRI';
  }

  // ------------------ Utilidades ------------------
  trackByIndex = (i: number) => i;
  trackByCustomerId = (_: number, c: Customer) => c?.name || c?.num_identificacion || _;
  trackByProductId = (_: number, product: Product) => product?.name || product?.codigo || _;

  get filteredProductSuggestions(): Product[] {
    return this.productSuggestions;
  }

  get productSearchHelpText(): string {
    if (!this.products.length) return 'Cargando productos…';
    if (!this.productSearchTerm.trim()) return 'Disponibles para agregar. Enter agrega el primero.';
    const count = this.filteredProductSuggestions.length;
    return `${count} ${count === 1 ? 'coincidencia' : 'coincidencias'}. Enter agrega la primera.`;
  }


  getProductPriceLabel(product: Product | null | undefined): string {
    return `$${this.safeMoney((product as any)?.precio).toFixed(2)}`;
  }

  getProductTaxLabel(product: Product | null | undefined): string {
    const tax = (product as any)?.tax_value ?? ((product as any)?.tax === 'IVA-15' ? 15 : 0);
    return `${tax || 0}% IVA`;
  }

  canIncreaseCartItem(index: number): boolean {
    const item = this.cartItems[index];
    if (!item) return false;
    return this.canUseCartQuantity(item, this.safeNumber(item.quantity, 0) + 1);
  }

  getCartStockLabel(item: CartItem): string {
    const product = this.getCartProduct(item);
    if (!product || !this.hasInventory(product)) return 'Sin control';
    return this.getInventoryLabel(product);
  }

  hasCartInventory(item: CartItem): boolean {
    return this.hasInventory(this.getCartProduct(item));
  }

  hasInventory(product: Product | null | undefined): boolean {
    return hasInventoryControl(product);
  }

  isLowStock(product: Product | null | undefined): boolean {
    return isLowStockProduct(product);
  }

  isOutOfStock(product: Product | null | undefined): boolean {
    return isOutOfStockProduct(product);
  }

  isProductBlocked(product: Product | null | undefined): boolean {
    return !canSellProduct(product);
  }

  getInventoryLabel(product: Product | null | undefined): string {
    return resolveInventoryLabel(product);
  }

  toUpper(ev: Event) {
    const el = ev.target as HTMLInputElement;
    const value = el.value?.toUpperCase() ?? '';
    this.customerForm.get('nombre')?.setValue(value, { emitEvent: false });
  }

  identificacionLengthValidator(): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      const tipo = this.customerForm?.get('tipo_identificacion')?.value;
      const valor = control.value;
      if (!valor) return null;
      const tipoId = (tipo || '').slice(0, 2);
      if (tipoId === '05' && valor?.length !== 10) { return { cedulaInvalida: true }; }
      if (tipoId === '04' && valor?.length !== 13) { return { rucInvalido: true }; }
      return null;
    };
  }

  getMaxLength(): number {
    const tipo = this.customerForm?.get('tipo_identificacion')?.value;
    return (tipo || '').slice(0, 2) === '05' ? 10 : 13;
  }

  private getErrorMessage(err: any): string {
    if (err?.error?._server_messages) {
      try {
        const messages = JSON.parse(err.error._server_messages);
        return JSON.parse(messages[0]).message.replace(/<[^>]*>?/gm, '');
      } catch {
        return 'Ocurrió un error al procesar la respuesta del servidor.';
      }
    }
    return err?.error?.message || 'Error desconocido.';
  }

  private safeNumber(v: any, def = 0): number {
    const n = Number(v);
    return Number.isFinite(n) ? n : def;
  }

  private safeMoney(v: any): number {
    const n = typeof v === 'string' ? parseFloat(v) : Number(v);
    return Number.isFinite(n) ? this.round2(n) : 0;
  }

  private round2(n: number): number {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  private getLiteEmissionEnvironment(): 'Pruebas' | 'Produccion' | '' {
    const business = this.capabilities.business || {};
    const fiscalLocation = this.capabilities.activeFiscalLocation || {};
    const value = business?.environment
      ?? business?.ambiente
      ?? business?.tax_profile?.environment
      ?? business?.tax_profile?.ambiente
      ?? business?.tax_context?.environment
      ?? business?.tax_context?.ambiente
      ?? fiscalLocation?.environment
      ?? fiscalLocation?.ambiente;
    const normalized = String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toUpperCase();
    if (normalized.includes('PROD')) return 'Produccion';
    if (normalized.includes('PRUEB') || normalized === 'TEST') return 'Pruebas';
    return '';
  }

  // ad-hoc helper
  private getTaxPct(it: CartItem): number {
    // Prioriza tax_value numérico (0 o 15); si no existe, compatibilidad con 'IVA-15'
    if (Number.isFinite(it.tax_value as number)) {
      return Math.max(0, (it.tax_value as number) / 100); // 15 -> 0.15
    }
    return it.tax === 'IVA-15' ? 0.15 : 0;
  }

  private resolveProduct(productSelection: Product | string | null): Product | null {
    if (!productSelection) return null;
    if (typeof productSelection !== 'string') return productSelection;
    return this.products.find((item) => item.name === productSelection) || null;
  }

  private getCartProduct(item: CartItem): Product | null {
    if (!item?.name || item.name === 'ADHOC') return null;
    return this.products.find(product => product.name === item.name) || null;
  }

  private canUseCartQuantity(item: CartItem, quantity: number): boolean {
    const product = this.getCartProduct(item);
    return canUseInventoryQuantity(product, quantity);
  }

  private extractInvoiceName(res: any): string {
    const message = res?.message ?? res ?? {};
    const data = message?.data ?? res?.data ?? {};
    return String(
      message?.invoice ??
      message?.invoice_name ??
      message?.name ??
      data?.invoice ??
      data?.invoice_name ??
      data?.name ??
      ''
    ).trim();
  }

  private refreshProductSuggestions(): void {
    const query = this.normalizeSearch(this.productSearchTerm);
    const source = this.products || [];

    if (!query) {
      this.productSuggestions = source.slice(0, 8);
      return;
    }

    this.productSuggestions = source
      .map(product => ({ product, score: this.getProductSearchScore(product, query) }))
      .filter(entry => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 12)
      .map(entry => entry.product);
  }

  private normalizeSearch(value: any): string {
    return String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  private getProductSearchScore(product: Product, query: string): number {
    const name = this.normalizeSearch((product as any)?.nombre);
    const code = this.normalizeSearch((product as any)?.codigo);
    const description = this.normalizeSearch((product as any)?.descripcion);
    const haystack = `${name} ${code} ${description}`;
    const tokens = query.split(/\s+/).filter(Boolean);

    if (!tokens.every(token => haystack.includes(token))) return 0;
    if (code === query || name === query) return 100;
    if (code.startsWith(query)) return 90;
    if (name.startsWith(query)) return 80;
    if (code.includes(query)) return 70;
    if (name.includes(query)) return 60;
    return 40;
  }


}
