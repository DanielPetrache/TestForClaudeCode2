/** Warnings returned next to a proposal; the owner decides what to do with each (D-01, D-02). */
export type AnafWarning =
  | 'anaf_inactive'
  | 'vat_on_collection'
  | 'split_vat'
  | 'address_from_fiscal_domicile'
  | 'county_unmapped';

/** A normalised client proposal built from one ANAF response. It is a proposal only: nothing is saved. */
export interface AnafCompanyProposal {
  cui: string;
  name: string;
  registrationNumber: string | null;
  caenCode: string | null;
  vatPayer: boolean;
  vatOnCollection: boolean;
  splitVat: boolean;
  inactive: boolean;
  eFacturaRegistered: boolean;
  registrationStatus: string | null;
  address: {
    country: 'RO';
    countyCode: string | null;
    sector: number | null;
    city: string | null;
    street: string | null;
    streetNumber: string | null;
    addressDetails: string | null;
    postalCode: string | null;
  };
}

export type AnafLookupResult =
  | { status: 'found'; company: AnafCompanyProposal; warnings: AnafWarning[]; raw: unknown; checkedAt: string }
  | { status: 'not_found' }
  | { status: 'invalid_input' }
  | { status: 'unavailable'; reason: 'timeout' | 'network' | 'http_error' | 'invalid_response' | 'busy' };

/** Port over the ANAF public VAT-payer lookup. Implementations never throw; failures are results. */
export interface AnafLookupPort {
  lookup(cui: string, onDate: string): Promise<AnafLookupResult>;
}
