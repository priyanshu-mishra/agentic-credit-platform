# Synthetic ESEF facts fixture (SYNTHETIC TEST DATA — not a real issuer)

`SYNA_FY2024.json` and `SYNA_FY2025.json` imitate the `aegis-esef-facts/1` artifacts that
`aegis ingest esef` extracts from an ESEF report package with Arelle. Every value is invented.
The LEI `SYNTHETICESEF0000000`-style identifier is not a registered LEI.

Built in by design:
- each annual report carries the current year and the prior-year comparative;
- the FY2025 report restates FY2024 operating profit (5,000m -> 5,100m EUR) to exercise the
  restated flag and as-of selection on the owner-declared publication time;
- one issuer extension concept (`syna:AdjustedEbit`) that must be rejected, never mapped;
- one exact inline duplicate of `Revenue` that must be de-duplicated.

Expected FY2025 metrics (hand computed): gross leverage 22000/(6000+4000) = 2.2,
net leverage (22000-3000)/10000 = 1.9, interest coverage 6000/1000 = 6, liquidity ratio
3000/4000 = 0.75, FCF 9000-(3500+500) = 5000, liquidity surplus 3000-4000 = -1000 (EUR m).
