import { COUNTY_CODES } from '@bh/contracts/common';
import { codePointLength, normalizeRoText } from '@bh/fiscal/ro-text';
import { z } from 'zod';
import type { AnafCompanyProposal, AnafWarning } from './port';

export type MappedAnaf =
  | { company: AnafCompanyProposal; warnings: AnafWarning[]; raw: unknown; checkedAt: string }
  | { invalid: true };

// ANAF is untrusted and its documentation and live output already diverge: every field is optional
// and nullable, and unknown keys are ignored (z.looseObject). Wrong types and overlong values make
// the whole response invalid; a value is never silently cut (threat T-1-26).
const text = z.string().nullish();
const textOrNumber = z.union([z.string(), z.number()]).nullish();
const flag = z.boolean().nullish();

const FoundSchema = z.looseObject({
  date_generale: z.looseObject({
    cui: textOrNumber,
    denumire: text,
    nrRegCom: text,
    cod_CAEN: textOrNumber,
    stare_inregistrare: text,
    statusRO_e_Factura: flag,
    // date_generale.iban is deliberately not read: it was empty in every live probe.
  }),
  inregistrare_scop_Tva: z.looseObject({ scpTVA: flag }).nullish(),
  inregistrare_RTVAI: z.looseObject({ statusTvaIncasare: flag }).nullish(),
  stare_inactiv: z.looseObject({ statusInactivi: flag }).nullish(),
  inregistrare_SplitTVA: z.looseObject({ statusSplitTVA: flag }).nullish(),
  adresa_sediu_social: z.record(z.string(), z.unknown()).nullish(),
  adresa_domiciliu_fiscal: z.record(z.string(), z.unknown()).nullish(),
});

/** Maximum lengths in code points (RESEARCH: ANAF is untrusted input). */
const CAPS = {
  name: 200,
  registrationNumber: 50,
  city: 100,
  street: 200,
  streetNumber: 20,
  addressDetails: 300,
  registrationStatus: 200,
} as const;

class InvalidAnafResponse extends Error {}

/** Normalised text, null when empty; over-long values throw instead of being truncated. */
function clean(value: string | number | null | undefined, cap: number): string | null {
  if (value === null || value === undefined) return null;
  const normalized = normalizeRoText(String(value));
  if (normalized === '') return null;
  if (codePointLength(normalized) > cap) throw new InvalidAnafResponse('field over its length cap');
  return normalized;
}

/** One address block with the s/d field prefix stripped. */
interface RawAddress {
  locality: string | null;
  street: string | null;
  streetNumber: string | null;
  details: string | null;
  postal: string | null;
  countyAuto: string | null;
  localityCode: string | null;
}

/** ANAF names the registered office fields s<name> and the fiscal domicile fields d<name>. */
function readAddress(block: Record<string, unknown> | null | undefined, prefix: 's' | 'd'): RawAddress {
  const read = (name: string): string | null => {
    const value = block?.[`${prefix}${name}`];
    if (value === null || value === undefined) return null;
    if (typeof value === 'string') return value;
    if (typeof value === 'number') return String(value);
    throw new InvalidAnafResponse(`address field ${prefix}${name} has an unexpected type`);
  };
  return {
    locality: read('denumire_Localitate'),
    street: read('denumire_Strada'),
    streetNumber: read('numar_Strada'),
    details: read('detalii_Adresa'),
    postal: read('cod_Postal'),
    countyAuto: read('cod_JudetAuto'),
    localityCode: read('cod_Localitate'),
  };
}

const isBlank = (value: string | null): boolean => value === null || normalizeRoText(value) === '';

/** Strips a leading "Mun. " or "Municipiul "; other prefixes (Oraș, Com., Sat) stay for the owner to edit. */
const stripMunicipality = (locality: string): string => locality.replace(/^(?:Mun\.|Municipiul)\s+/i, '');

const isCountyCode = (value: string): boolean => (COUNTY_CODES as readonly string[]).includes(value);

function mapAddress(raw: RawAddress, warnings: AnafWarning[]): AnafCompanyProposal['address'] {
  let countyCode: string | null = null;
  const countyAuto = raw.countyAuto === null ? '' : normalizeRoText(raw.countyAuto).toUpperCase();
  if (isCountyCode(countyAuto)) countyCode = countyAuto;
  else warnings.push('county_unmapped');

  let sector: number | null = null;
  let city: string | null;
  if (countyCode === 'B') {
    const parsed = Number(raw.localityCode === null ? Number.NaN : normalizeRoText(raw.localityCode));
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 6) sector = parsed;
    else warnings.push('county_unmapped');
    city = 'București';
  } else {
    const locality = raw.locality === null ? null : normalizeRoText(raw.locality);
    city = locality === null || locality === '' ? null : clean(stripMunicipality(locality), CAPS.city);
  }

  const postal = raw.postal === null ? null : normalizeRoText(raw.postal);
  return {
    country: 'RO',
    countyCode,
    sector,
    city,
    street: clean(raw.street, CAPS.street),
    streetNumber: clean(raw.streetNumber, CAPS.streetNumber),
    addressDetails: clean(raw.details, CAPS.addressDetails),
    postalCode: postal !== null && /^\d{6}$/.test(postal) ? postal : null,
  };
}

/**
 * Turns the first element of ANAF's `found` array into a normalised client proposal plus warnings.
 * Returns `{ invalid: true }` for anything malformed or over a length cap. Pure: no I/O.
 */
export function mapAnafFound(found0: unknown, now: Date): MappedAnaf {
  const parsed = FoundSchema.safeParse(found0);
  if (!parsed.success) return { invalid: true };
  const found = parsed.data;
  const general = found.date_generale;

  try {
    const name = clean(general.denumire, CAPS.name);
    const cui = general.cui === null || general.cui === undefined ? '' : String(general.cui).trim();
    if (name === null || !/^\d{2,10}$/.test(cui)) return { invalid: true };

    const warnings: AnafWarning[] = [];

    // Registered office first; the fiscal domicile only when the office has neither locality nor street.
    let address = readAddress(found.adresa_sediu_social, 's');
    if (isBlank(address.locality) && isBlank(address.street)) {
      const domicile = readAddress(found.adresa_domiciliu_fiscal, 'd');
      if (!isBlank(domicile.locality) || !isBlank(domicile.street)) {
        address = domicile;
        warnings.push('address_from_fiscal_domicile');
      }
    }

    const caen = general.cod_CAEN === null || general.cod_CAEN === undefined ? null : String(general.cod_CAEN).trim();
    const inactive = found.stare_inactiv?.statusInactivi === true;
    const vatOnCollection = found.inregistrare_RTVAI?.statusTvaIncasare === true;
    const splitVat = found.inregistrare_SplitTVA?.statusSplitTVA === true;
    if (inactive) warnings.push('anaf_inactive');
    if (vatOnCollection) warnings.push('vat_on_collection');
    if (splitVat) warnings.push('split_vat');

    const company: AnafCompanyProposal = {
      cui,
      name,
      registrationNumber: clean(general.nrRegCom, CAPS.registrationNumber),
      caenCode: caen !== null && /^\d{4}$/.test(caen) ? caen : null,
      vatPayer: found.inregistrare_scop_Tva?.scpTVA === true,
      vatOnCollection,
      splitVat,
      inactive,
      eFacturaRegistered: general.statusRO_e_Factura === true,
      registrationStatus: clean(general.stare_inregistrare, CAPS.registrationStatus),
      address: mapAddress(address, warnings),
    };
    return { company, warnings, raw: found0, checkedAt: now.toISOString() };
  } catch (err) {
    if (err instanceof InvalidAnafResponse) return { invalid: true };
    throw err;
  }
}
