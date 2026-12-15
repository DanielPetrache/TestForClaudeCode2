# API Coverage — ANAF public VAT-payer lookup (PlatitorTvaRest v9)

> Full coverage by default. Opt-outs are explicit, reasoned decisions.

Endpoint: `POST https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva` (public, no auth, max 100 CUIs per request, 1 request per second). Integrated in plan 01-07 (adapter, mapper, lookup route) and consumed by plan 01-08 (client diff-and-confirm). Source: 01-RESEARCH.md "ANAF public CUI lookup: verified contract".

| capability | decision | reason |
|---|---|---|
| lookup-single-cui | INTEGRATE | one CUI per request, `data` = today in Europe/Bucharest |
| found-response-200 | INTEGRATE | `found[0]` parsed with a lenient Zod schema |
| not-found-response-404 | INTEGRATE | HTTP 404 with JSON body maps to `not_found`, never to `unavailable` |
| bad-request-response-400 | INTEGRATE | maps to `invalid_input` |
| general-data | INTEGRATE | `date_generale`: denumire, nrRegCom, codPostal, stare_inregistrare (D-01) |
| vat-registration-status | INTEGRATE | `inregistrare_scop_Tva.scpTVA` sets client VAT-payer status (D-01) |
| vat-on-collection-status | INTEGRATE | `inregistrare_RTVAI.statusTvaIncasare` exposed as a warning flag |
| inactive-taxpayer-status | INTEGRATE | `stare_inactiv.statusInactivi` exposed as a warning flag |
| split-vat-status | INTEGRATE | `inregistrare_SplitTVA.statusSplitTVA` exposed as a warning flag |
| efactura-registry-status | INTEGRATE | `date_generale.statusRO_e_Factura` exposed as a flag |
| registered-office-address | INTEGRATE | `adresa_sediu_social` is the primary structured address (county, sector) |
| fiscal-domicile-address | INTEGRATE | `adresa_domiciliu_fiscal` used only when the registered-office block is empty |
| raw-response-snapshot | INTEGRATE | full raw payload stored as `anaf_snapshot` jsonb on verified clients |
| batch-lookup-up-to-100-cuis | OPT-OUT | not needed yet: a single owner looks up one client CUI at a time; bulk re-verification is not in Phase 1 scope |
| historical-date-lookup | OPT-OUT | not needed yet: Phase 1 checks status as of today; status on an invoice date can be added when a later phase needs it |
| general-data-iban | OPT-OUT | `date_generale.iban` was empty in every live probe; kept only inside the raw snapshot, never mapped |
