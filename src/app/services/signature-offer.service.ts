import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from 'src/environments/environment';
import { REQUIRE_AUTH } from '../core/interceptor/auth-context';

export interface SignaturePrice {
  label: string;
  days: number;
  /** Con IVA incluido. */
  price: number;
  /** null si la vigencia es menor a un año. */
  price_per_year: number | null;
  recommended: boolean;
}

export interface SignatureOffer {
  person_type: 'Natural' | 'Juridica';
  prices: SignaturePrice[];
  /** Mensaje genérico ya armado (respaldo). */
  whatsapp_url: string;
  /** Número de ventas de BMARC, sin «+». */
  whatsapp_number?: string;
  business_name?: string;
  ruc?: string;
  /** Días que faltan para que venza la firma (negativo = vencida); null sin firma. */
  days_left: number | null;
}

/** Oferta de firmas de BMARC (`facturada_core.api.signature_offer.get_signature_offer`). */
@Injectable({ providedIn: 'root' })
export class SignatureOfferService {
  private readonly api = `${environment.apiUrl}/method/facturada_core.api.signature_offer`;

  constructor(private http: HttpClient) {}

  getOffer(business: string): Observable<SignatureOffer | null> {
    const params = new HttpParams().set('business', business);
    return this.http
      .get<any>(`${this.api}.get_signature_offer`, {
        params,
        withCredentials: true,
        context: new HttpContext().set(REQUIRE_AUTH, true),
      })
      .pipe(map((res) => (res?.message?.data ?? null) as SignatureOffer | null));
  }
}
