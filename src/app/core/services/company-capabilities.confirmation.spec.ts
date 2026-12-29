import { TestBed } from '@angular/core/testing';
import { CompanyCapabilitiesService } from './company-capabilities.service';
import { UtilsService } from './utils.service';

describe('Capacidades — pedidos por confirmar', () => {
  let service: CompanyCapabilitiesService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [{ provide: UtilsService, useValue: jasmine.createSpyObj('UtilsService', ['cambiarAmbiente']) }] });
    service = TestBed.inject(CompanyCapabilitiesService);
  });

  afterEach(() => localStorage.clear());

  function load(restaurant?: any): void {
    service.setFromResponse({
      business: { name: 'B' },
      features: { restaurant: true, orders: true },
      business_role: 'Cajero',
      permissions: ['billing.create', 'restaurant.orders.update'],
      ...(restaurant === undefined ? {} : { ui_capabilities: { modules: { restaurant } } }),
    });
  }

  it('lee del backend quién espera confirmación y quién confirma', () => {
    load({ orders_need_confirmation: true, can_confirm_orders: false });
    expect(service.ordersNeedConfirmation).toBeTrue();
    expect(service.canConfirmOrders).toBeFalse();
    load({ orders_need_confirmation: false, can_confirm_orders: true });
    expect(service.ordersNeedConfirmation).toBeFalse();
    expect(service.canConfirmOrders).toBeTrue();
  });

  it('con un backend antiguo (sin los campos o sin ui_capabilities) ambos son false', () => {
    for (const restaurant of [undefined, {}]) {
      load(restaurant);
      expect(service.ordersNeedConfirmation).toBeFalse();
      expect(service.canConfirmOrders).toBeFalse();
    }
  });
});
