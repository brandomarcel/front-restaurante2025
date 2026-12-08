import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, OnInit } from '@angular/core';
import { CompanyCapabilitiesService } from 'src/app/core/services/company-capabilities.service';
import { SignatureOffer, SignatureOfferService, SignaturePrice } from 'src/app/services/signature-offer.service';

/** Vigencias que muestra el modo compacto. */
const COMPACT_DAYS = [365, 730, 1095];
const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

let nextId = 0;

/**
 * Oferta de firmas de BMARC: el negocio elige una vigencia y «Pedir por WhatsApp» abre el chat con la vigencia y el
 * precio elegidos. Los precios vienen del backend (`get_signature_offer`), nunca el costo del proveedor.
 */
@Component({
  selector: 'app-signature-offer-card',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './signature-offer-card.component.html',
})
export class SignatureOfferCardComponent implements OnChanges, OnInit {
  /** Si no se indica, usa el negocio activo. */
  @Input() businessId: string | null = null;
  @Input() compact = false;

  offer: SignatureOffer | null = null;
  selectedDays: number | null = null;
  readonly groupName = `signature-offer-${++nextId}`;
  private loadedFor = '';

  constructor(
    private service: SignatureOfferService,
    private capabilities: CompanyCapabilitiesService,
  ) {}

  ngOnChanges(): void {
    const business = this.businessId || this.capabilities.activeBusinessId || '';
    if (!business || business === this.loadedFor) return;
    this.loadedFor = business;
    this.offer = null;
    this.service.getOffer(business).subscribe({
      next: (offer) => {
        if (business !== this.loadedFor) return;
        this.offer = offer;
        this.selectedDays = this.defaultDays();
      },
      error: () => (this.offer = null),
    });
  }

  ngOnInit(): void {
    this.ngOnChanges();
  }

  get prices(): SignaturePrice[] {
    const all = this.offer?.prices ?? [];
    return this.compact ? all.filter((p) => COMPACT_DAYS.includes(p.days)) : all;
  }

  get selected(): SignaturePrice | null {
    return this.prices.find((p) => p.days === this.selectedDays) ?? null;
  }

  get personLabel(): string {
    return this.offer?.person_type === 'Juridica' ? 'persona jurídica' : 'persona natural';
  }

  select(price: SignaturePrice): void {
    this.selectedDays = price.days;
  }

  /** Fecha aproximada hasta la que valdría una firma emitida hoy. */
  validUntil(price: SignaturePrice, today = new Date()): string {
    const end = new Date(today.getFullYear(), today.getMonth(), today.getDate() + price.days);
    return price.days < 365
      ? `${end.getDate()} de ${MONTHS[end.getMonth()]}`
      : `${MONTHS[end.getMonth()]} de ${end.getFullYear()}`;
  }

  get whatsappHref(): string {
    const offer = this.offer;
    const price = this.selected;
    if (!offer) return '';
    if (!price || !offer.whatsapp_number) return offer.whatsapp_url;
    const who = offer.business_name ? ` de ${offer.business_name}${offer.ruc ? ` (RUC ${offer.ruc})` : ''}` : '';
    const message =
      `Hola, quiero renovar la firma electrónica${who}: ` +
      `${price.label} de ${this.personLabel}, ${this.money(price.price)}.`;
    return `https://wa.me/${offer.whatsapp_number}?text=${encodeURIComponent(message)}`;
  }

  money(value: number | null): string {
    return '$' + (Number(value) || 0).toFixed(2).replace('.', ',');
  }

  private defaultDays(): number | null {
    const list = this.prices;
    return (list.find((p) => p.recommended) ?? list.find((p) => p.days === 365) ?? list[0])?.days ?? null;
  }
}
