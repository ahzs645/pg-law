# pg-law

Run the Prince George municipal screening engine outside [PGMaps](https://github.com/ahzs645/PGMaps). The command reads local JSON. It does not query City services, send case files anywhere or grant approval.

[PGMaps is the source of the rules](https://github.com/ahzs645/PGMaps/tree/247e6850ba0a7c93a14934f1823777e536d64661/src/maps/bcassessment/bylaws/municipal). This checkout includes the same evaluator, tests, source catalogue, amendment records and mapped exhibit metadata. The [manifest](snapshot/manifest.json) pins their source commit and SHA-256 digests. [Scope and limitations](https://github.com/ahzs645/PGMaps/blob/247e6850ba0a7c93a14934f1823777e536d64661/docs/municipal-bylaw-engine.md) describe which parts of the 15 source bylaws have automated checks.

## Use

Use Node 22 or 24. Install the locked dependencies and run the checks.

```sh
npm ci --ignore-scripts
npm run check
npm run --silent evaluate -- --edition
npm run --silent evaluate -- examples/height.json
```

[The example](examples/height.json) is synthetic. It checks 11.1 m against the printed RS2 baseline of 11 m. The result identifies the section and PDF page. Read the applicable exceptions before acting.

To replay a property, open **BC Assessment → Bylaws and overlays → Project and bylaw review** in PGMaps. Select the matching public observation date and choose **Save review**. Supply that file as input. The evaluator checks the stored facts and recalculates from its own sources. It ignores saved conclusions. A LegalKit findings export is a read-only summary and cannot substitute for site inputs.

```sh
npm run --silent evaluate -- ../private/saved-review.json ../private/new-review.json
```

Output goes to standard output unless a new filename is given. The command refuses to overwrite files. Keep all real case files and reports outside Git. The output includes the address, PID and project evidence when supplied.

You can also supply the two fields `site` and `project` directly. Use the [schema](snapshot/src/maps/bcassessment/bylaws/municipal/model.ts). Provide confirmed facts and measured layers, keeping the site footprint area separate from proposed lot dimensions. Omit unknown measurements and answers. An unavailable layer is different from a measured absence. Other dates show dated amendment leads and withhold the current edition's numeric checks. A public observation cannot establish the authoritative in-force date.

The edition command lists supported observations and the full engine digest. The December 11, 12 and 13 observations use identical register and PDF inputs. Version 2 files require the matching engine revision. Use the corresponding snapshot commit for an older engine. Version 1 inputs from supported observations can be recalculated under the installed rules. Legacy footprints never substitute for gross area. Read-only reports for unsupported dates cannot supply evidence for an offline calculation.

### Comparing alternative zones

A scoped review can carry `site.cityZoning` with the cadastral field, mapped codes from the City footprint and number of matching records. For example, keep `"cityZoning":{"attribute":["RS1"],"mapped":["AR3"],"records":1}` separate from the measured assessment overlays. The output lists `zoneOptions` with their sources and recomputes each alternative. Unresolved comparisons stay under review. A `conditionalStatus` describes what would follow only if that zone applied. Never use it as a site determination.

## Public data replay

[The pinned public comparison](snapshot/docs/research/prince-george-bylaws/municipal-backtest.json) records the original data digests. With the corresponding PGMaps replay outside this checkout, run the following command.

```sh
npm run backtest -- ../municipal-run/replay.json
```

The command checks the input digest and compares zoning and five protection-area counts against the pinned PGMaps results. The December 13, 2026 run processed 33,074 cadastral features, 80 zone codes and 32,794 comparable zoning records. It reproduced 148 discrepancies and 217 completed variance candidates across 203 current features. Another 13 records were marked denied, bringing the combined total to 213 features. Three features occurred under both statuses. The replay checks all seven audit cutoffs, the discrepancy list digest, and the 12 reversals among 23 direct conflicts for a hypothetical 1,000 m² subdivision 25 m wide. The unit suite tests 16 recorded departures from [11 Council motions](snapshot/docs/research/prince-george-bylaws/council-variances.json), including one defeated approval motion. The engine tests the printed requirements separately from the vote. These are agreement checks between public datasets. Independently reviewed professional determinations are still needed. Use PGMaps for new GIS extraction, application routing, geometry comparisons, legislative monitoring and the strict release checks.

The December 13 screen distinguishes confirmed split zoning from alternative data sources. Provide the surveyed evidence and confirm that all listed zones apply to the same proposed lot or portion before comparing area bounds. Enter RT1 site width in `width` and the separate lot width in `lotWidth`. Indicate any applicable subdivision exception. A possible strata plan can hold individual minimums until the lot type and whole-plan facts are checked. One of the 12 hypothetical reversals was held when the plan reference was included in PGMaps. The baseline trial deliberately omits plan facts.

The engine checks the parcel and subdivision minimum separately under § 5.18. Mapped areas falling on different sides of the 4,000 or 4,050 m² boundaries trigger a review. Neither measurement is substituted for a surveyed input. PGMaps rechecked the same 148 discrepancies directly on City geometry. The offline replay verifies the stored intersection results and counts, including numeric parcel identifiers.

## Refresh from PGMaps

Edit and test rules in PGMaps first. After the public backtest is refreshed and committed, supply a local PGMaps checkout and its reviewed 40-character commit.

```sh
npm run sync -- ../PGMaps "$(git -C ../PGMaps rev-parse origin/main)"
npm run check
```

The sync command reads an explicit list of tracked files from the selected Git commit. Review the manifest, update the synthetic example date if the edition changes, and rerun the matching public replay. Avoid editing snapshot files directly. PGMaps code retains its [license](snapshot/LICENSE). City publications and public GIS data remain subject to their source terms.
