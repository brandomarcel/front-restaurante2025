import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, OnInit } from '@angular/core';
import { CompanyCapabilitiesService } from 'src/app/core/services/company-capabilities.service';
import { SignatureOffer, SignatureOfferService, SignaturePrice } from 'src/app/services/signature-offer.service';

/** Vigencias que muestra el modo compacto. */
const COMPACT_DAYS = [365, 730, 1095];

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
        if (business === this.loadedFor) this.offer = offer;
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

  money(value: number): string {
    return '$' + (Number(value) || 0).toFixed(2).replace('.', ',');
  }
}
