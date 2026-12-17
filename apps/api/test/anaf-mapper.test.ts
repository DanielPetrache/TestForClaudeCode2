import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { mapAnafFound, type MappedAnaf } from '../src/modules/anaf/mapper';
import type { AnafCompanyProposal, AnafWarning } from '../src/modules/anaf/port';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'anaf');
const NOW = new Date('2026-12-17T10:00:00.000Z');

interface Wrapper {
  httpStatus: number;
  body: { found?: Array<Record<string, Record<string, unknown>>> };
}

function loadFound(name: string): Record<string, Record<string, unknown>> {
  const wrapper = JSON.parse(readFileSync(join(FIXTURES, name), 'utf8')) as Wrapper;
  const first = wrapper.body.found?.[0];
  if (!first) throw new Error(`fixture ${name} has no found[0]`);
  return first;
}

/** Fresh deep copy of a fixture so a test can edit it. */
const clone = <T>(value: T): T => structuredClone(value);

function mapped(input: unknown): { company: AnafCompanyProposal; warnings: AnafWarning[]; raw: unknown; checkedAt: string } {
  const result: MappedAnaf = mapAnafFound(input, NOW);
  if ('invalid' in result) throw new Error('expected a mapped proposal, got the invalid marker');
  return result;
}

describe('fixtures', () => {
  it('all five recorded wrappers carry httpStatus and body', () => {
    for (const name of [
      'found-14399840-bucuresti.json',
      'found-5022670-cluj.json',
      'found-2816464-bacau.json',
      'not-found-99999999.json',
      'bad-request.json',
    ]) {
      const wrapper = JSON.parse(readFileSync(join(FIXTURES, name), 'utf8')) as Record<string, unknown>;
      expect(typeof wrapper.httpStatus, name).toBe('number');
      expect(wrapper.body, name).toBeDefined();
    }
  });
});

describe('mapAnafFound - Bucharest', () => {
  const found = loadFound('found-14399840-bucuresti.json');

  it('maps the registered office to county B, sector 6 and city București', () => {
    const { company, warnings } = mapped(found);
    expect(company.address.countyCode).toBe('B');
    expect(company.address.sector).toBe(6);
    expect(company.address.city).toBe('București');
    expect(company.address.country).toBe('RO');
    expect(warnings).not.toContain('address_from_fiscal_domicile');
  });

  it('copies the Reg. Com. number, VAT-payer flag, cui, CAEN and e-Factura status from the fixture', () => {
    const { company } = mapped(found);
    expect(company.cui).toBe('14399840');
    expect(company.name).toBe('DANTE INTERNATIONAL SA');
    expect(company.registrationNumber).toBe(found.date_generale?.nrRegCom);
    expect(company.vatPayer).toBe(found.inregistrare_scop_Tva?.scpTVA);
    expect(company.caenCode).toBe('4754');
    expect(company.eFacturaRegistered).toBe(false);
    expect(company.inactive).toBe(false);
    expect(company.vatOnCollection).toBe(false);
    expect(company.splitVat).toBe(false);
  });

  it('turns cedilla diacritics into comma-below everywhere in the proposal', () => {
    const { company } = mapped(found);
    expect(company.address.street).toBe('Șos. Virtuți');
    expect(JSON.stringify(company)).not.toMatch(/[ŞşŢţ]/);
  });

  it('normalises a cedilla company name to comma-below', () => {
    const edited = clone(found);
    edited.date_generale!.denumire = 'ŞANTIERUL ŢARA SRL';
    const { company } = mapped(edited);
    expect(company.name).toBe('ȘANTIERUL ȚARA SRL');
  });

  it('maps street number, details and a six-digit postal code', () => {
    const edited = clone(found);
    edited.adresa_sediu_social!.scod_Postal = '060787';
    const { company } = mapped(edited);
    expect(company.address.streetNumber).toBe('148');
    expect(company.address.addressDetails).toBe('spatiul E47');
    expect(company.address.postalCode).toBe('060787');
  });

  it('keeps the whole input as raw and stamps checkedAt from the injected clock', () => {
    const result = mapped(found);
    expect(result.raw).toBe(found);
    expect(result.checkedAt).toBe('2026-12-17T10:00:00.000Z');
  });

  it('falls back to the fiscal domicile (sector 2) with a warning when the registered office is blank', () => {
    const edited = clone(found);
    edited.adresa_sediu_social!.sdenumire_Localitate = '';
    edited.adresa_sediu_social!.sdenumire_Strada = '';
    const { company, warnings } = mapped(edited);
    expect(company.address.sector).toBe(2);
    expect(company.address.city).toBe('București');
    expect(company.address.street).toBe('Str. Gara Herăstrău');
    expect(company.address.streetNumber).toBe('6');
    expect(warnings).toContain('address_from_fiscal_domicile');
  });

  it('keeps the registered office when the fiscal domicile is missing too', () => {
    const edited = clone(found);
    edited.adresa_sediu_social!.sdenumire_Localitate = '';
    edited.adresa_sediu_social!.sdenumire_Strada = '';
    delete (edited as Record<string, unknown>).adresa_domiciliu_fiscal;
    const { company, warnings } = mapped(edited);
    expect(company.address.street).toBeNull();
    expect(warnings).not.toContain('address_from_fiscal_domicile');
  });

  it('flags a Bucharest sector outside 1-6 as unmapped and leaves the sector null', () => {
    const edited = clone(found);
    edited.adresa_sediu_social!.scod_Localitate = '9';
    const { company, warnings } = mapped(edited);
    expect(company.address.countyCode).toBe('B');
    expect(company.address.sector).toBeNull();
    expect(warnings).toContain('county_unmapped');
  });
});

describe('mapAnafFound - other counties', () => {
  it('maps Cluj to CJ with no sector and the locality without "Mun."', () => {
    const { company } = mapped(loadFound('found-5022670-cluj.json'));
    expect(company.address.countyCode).toBe('CJ');
    expect(company.address.sector).toBeNull();
    expect(company.address.city).toBe('Cluj-Napoca');
    expect(company.name).toBe('BANCA TRANSILVANIA SA');
    expect(company.address.street).toBe('Cal. Dorobanților');
  });

  it('maps Bacău to BC with no sector', () => {
    const { company } = mapped(loadFound('found-2816464-bacau.json'));
    expect(company.address.countyCode).toBe('BC');
    expect(company.address.sector).toBeNull();
    expect(company.address.city).toBe('Bacău');
    expect(company.address.postalCode).toBe('600093');
  });

  it('removes a leading "Municipiul " too, and keeps other prefixes as they are', () => {
    const cluj = loadFound('found-5022670-cluj.json');
    const a = clone(cluj);
    a.adresa_sediu_social!.sdenumire_Localitate = 'Municipiul Cluj-Napoca';
    expect(mapped(a).company.address.city).toBe('Cluj-Napoca');
    const b = clone(cluj);
    b.adresa_sediu_social!.sdenumire_Localitate = 'Oraş Baia Sprie';
    expect(mapped(b).company.address.city).toBe('Oraș Baia Sprie');
  });

  it('maps a county code outside the 42 ISO codes to null with county_unmapped', () => {
    const edited = clone(loadFound('found-5022670-cluj.json'));
    edited.adresa_sediu_social!.scod_JudetAuto = 'XX';
    const { company, warnings } = mapped(edited);
    expect(company.address.countyCode).toBeNull();
    expect(warnings).toContain('county_unmapped');
  });

  it('upper-cases a lower-case county code', () => {
    const edited = clone(loadFound('found-5022670-cluj.json'));
    edited.adresa_sediu_social!.scod_JudetAuto = 'cj';
    expect(mapped(edited).company.address.countyCode).toBe('CJ');
  });
});

describe('mapAnafFound - status warnings', () => {
  const base = loadFound('found-14399840-bucuresti.json');

  it('returns anaf_inactive for an inactive taxpayer', () => {
    const edited = clone(base);
    edited.stare_inactiv!.statusInactivi = true;
    const { company, warnings } = mapped(edited);
    expect(warnings).toContain('anaf_inactive');
    expect(company.inactive).toBe(true);
  });

  it('returns vat_on_collection for VAT on collection', () => {
    const edited = clone(base);
    edited.inregistrare_RTVAI!.statusTvaIncasare = true;
    const { company, warnings } = mapped(edited);
    expect(warnings).toContain('vat_on_collection');
    expect(company.vatOnCollection).toBe(true);
  });

  it('returns split_vat for split VAT', () => {
    const edited = clone(base);
    edited.inregistrare_SplitTVA!.statusSplitTVA = true;
    const { company, warnings } = mapped(edited);
    expect(warnings).toContain('split_vat');
    expect(company.splitVat).toBe(true);
  });

  it('maps statusRO_e_Factura to eFacturaRegistered', () => {
    const edited = clone(base);
    edited.date_generale!.statusRO_e_Factura = true;
    expect(mapped(edited).company.eFacturaRegistered).toBe(true);
  });

  it('treats missing status blocks as false', () => {
    const edited = clone(base) as Record<string, unknown>;
    delete edited.stare_inactiv;
    delete edited.inregistrare_RTVAI;
    delete edited.inregistrare_SplitTVA;
    delete edited.inregistrare_scop_Tva;
    const { company, warnings } = mapped(edited);
    expect(company.inactive).toBe(false);
    expect(company.vatPayer).toBe(false);
    expect(warnings).toEqual([]);
  });
});

describe('mapAnafFound - field rules', () => {
  const base = loadFound('found-14399840-bucuresti.json');

  it.each(['60787', '1234567', 'abcdef', ''])('sets postalCode to null for %j (not six digits)', (postal) => {
    const edited = clone(base);
    edited.adresa_sediu_social!.scod_Postal = postal;
    expect(mapped(edited).company.address.postalCode).toBeNull();
  });

  it('never maps date_generale.iban', () => {
    const edited = clone(base);
    edited.date_generale!.iban = 'RO49AAAA1B31007593840000';
    expect(JSON.stringify(mapped(edited).company)).not.toContain('RO49AAAA');
  });

  it('maps a CAEN code that is not four digits to null', () => {
    const edited = clone(base);
    edited.date_generale!.cod_CAEN = '47';
    expect(mapped(edited).company.caenCode).toBeNull();
  });

  it('maps empty text to null', () => {
    const edited = clone(base);
    edited.date_generale!.nrRegCom = '   ';
    edited.adresa_sediu_social!.sdetalii_Adresa = '';
    const { company } = mapped(edited);
    expect(company.registrationNumber).toBeNull();
    expect(company.address.addressDetails).toBeNull();
  });

  it('ignores unknown extra keys', () => {
    const edited = clone(base) as Record<string, unknown>;
    edited.brandNewBlock = { anything: 1 };
    (edited.date_generale as Record<string, unknown>).newField = 'x';
    expect(mapped(edited).company.cui).toBe('14399840');
  });

  it('accepts a cui delivered as a string', () => {
    const edited = clone(base);
    edited.date_generale!.cui = '14399840';
    expect(mapped(edited).company.cui).toBe('14399840');
  });
});

describe('mapAnafFound - invalid input', () => {
  const base = loadFound('found-14399840-bucuresti.json');

  it('returns the invalid marker for a name over 200 code points, without truncating', () => {
    const edited = clone(base);
    edited.date_generale!.denumire = 'A'.repeat(201);
    expect(mapAnafFound(edited, NOW)).toEqual({ invalid: true });
  });

  it('counts code points, so 200 diacritic characters are still accepted', () => {
    const edited = clone(base);
    edited.date_generale!.denumire = 'Ț'.repeat(200);
    expect(mapped(edited).company.name).toBe('Ț'.repeat(200));
  });

  it.each([
    ['registrationNumber', 'date_generale', 'nrRegCom', 51],
    ['registrationStatus', 'date_generale', 'stare_inregistrare', 201],
    ['city', 'adresa_sediu_social', 'sdenumire_Localitate', 101],
    ['street', 'adresa_sediu_social', 'sdenumire_Strada', 201],
    ['streetNumber', 'adresa_sediu_social', 'snumar_Strada', 21],
    ['addressDetails', 'adresa_sediu_social', 'sdetalii_Adresa', 301],
  ])('returns the invalid marker when %s is over its cap', (_label, block, key, length) => {
    const edited = clone(base);
    edited[block]![key] = 'x'.repeat(length);
    expect(mapAnafFound(edited, NOW)).toEqual({ invalid: true });
  });

  it('city cap applies to the locality for a non-Bucharest county', () => {
    const edited = clone(loadFound('found-5022670-cluj.json'));
    edited.adresa_sediu_social!.sdenumire_Localitate = `Mun. ${'x'.repeat(101)}`;
    expect(mapAnafFound(edited, NOW)).toEqual({ invalid: true });
  });

  it('returns the invalid marker when date_generale is missing', () => {
    const edited = clone(base) as Record<string, unknown>;
    delete edited.date_generale;
    expect(mapAnafFound(edited, NOW)).toEqual({ invalid: true });
  });

  it.each([undefined, null, 'text', 42, []])('returns the invalid marker for non-object input %j', (input) => {
    expect(mapAnafFound(input, NOW)).toEqual({ invalid: true });
  });

  it('returns the invalid marker when the name is empty or the cui is not numeric', () => {
    const noName = clone(base);
    noName.date_generale!.denumire = '  ';
    expect(mapAnafFound(noName, NOW)).toEqual({ invalid: true });
    const badCui = clone(base);
    badCui.date_generale!.cui = 'abc';
    expect(mapAnafFound(badCui, NOW)).toEqual({ invalid: true });
  });

  it('returns the invalid marker when a field has the wrong type', () => {
    const edited = clone(base);
    edited.date_generale!.denumire = { nested: true };
    expect(mapAnafFound(edited, NOW)).toEqual({ invalid: true });
  });
});
