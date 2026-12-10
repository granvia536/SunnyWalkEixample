# Geographic data sources and method

This project requires real street, block, pavement and building geometry. The original SunnyWalk corridor model is not a suitable substitute for district-wide geometry.

## Neighbourhood boundaries

- Publisher: Ajuntament de Barcelona.
- Dataset: [Unitats administratives de la ciutat de Barcelona](https://opendata-ajuntament.barcelona.cat/data/es/dataset/20170706-districtes-barris).
- Official dataset licence: CC BY 4.0.
- The initial `public/data/neighbourhoods.geojson` is a three-feature extract from the Barcelona boundary shapefiles converted to GeoJSON by [martgnz/bcn-geodata](https://github.com/martgnz/bcn-geodata). That repository identifies Ajuntament de Barcelona / CartoBCN as the source and CC-BY as the source licence; its boundary conversion is dated 2020. Treat this as a provisional boundary layer pending replacement/verification against the current official GeoJSON distribution.

## Street and block geometry

Preferred vector source: Ajuntament de Barcelona's [1:1000 topographic base map](https://datos.gob.es/es/catalogo/l01080193-mapa-base-topografico-de-la-ciduad-de-barcelona), distributed as `Topografic_1-1000.gpkg` (618.3 MB; distribution updated 31 January 2023; CC BY 4.0). Its description covers the road network, altimetry, urban furniture and other topographic features. The actual GeoPackage layer names and schemas must be inspected before selecting the street, block and pavement layers.

The municipal [base road map WMS](https://datos.gob.es/en/catalogo/l01080193-mapa-base-de-viabilidad-de-la-ciudad-de-barcelona) explicitly depicts block façade outlines, parks, pavements and road separators; it is a visual reference service, not a vector download. The municipal [street gazetteer](https://datos.gob.es/es/catalogo/l01080193-callejero-de-la-ciudad-de-barcelona) supplies official street names (CSV/JSON; last distribution update 12 November 2024; monthly update frequency). It does not by itself provide the street geometry.

The import workflow in `.github/workflows/import-barcelona-gis.yml` downloads and inspects the municipal topographic GeoPackage and street gazetteer. Do not treat streets, blocks or pavements as imported until the layer report has been reviewed and the selected geometries have been extracted and validated.

OpenStreetMap can supplement missing topology and names. If used, attribute OpenStreetMap contributors and comply with the ODbL share-alike requirements: https://www.openstreetmap.org/copyright.

## Building heights

The supplied source package `Ciutat_Model_Edificacions_3D.slpk` is an I3S 1.10 3D Object Scene Layer. Its internal metadata identifies EPSG:3857 horizontal coordinates, Alicante gravity-related heights in metres, and the source fields `BARRI`, `Z_MIN_VOL`, `Z_MAX_VOL` and `OBJECTID`. The three target neighbourhood codes are 08, 09 and 10. The original source package was integrity-tested before extraction.

The reproducible extractor is `scripts/extract-barcelona-buildings.py`. It reconstructs a footprint from the union of lowest-level mesh triangles and exports one feature per source mesh object/component. The validated local extraction contains 15,352 objects for L'Antiga Esquerra, 13,721 for La Nova Esquerra and 10,256 for Sant Antoni. These are not guaranteed to be one feature per cadastral building. See `public/data/building-extraction-manifest.json` for the source hash, output hashes, feature counts and height ranges.

Ajuntament de Barcelona also publishes the 2026 *Model Tridimensional d'edificacions CAD 3D*, with separate neighbourhood DWG downloads and a CC BY 4.0 licence. The [municipal dataset page](https://portaldades.ajuntament.barcelona.cat/mapes/146) provides that alternative source.

The ICGC also publishes a 1 m normalized digital surface/height model derived from LiDAR flights from 2021–2023 under CC BY 4.0. This can be used to validate building heights and identify vegetation, subject to coverage and processing checks.

## Solar calculations

- Solar position: retain the NOAA/Meeus calculation in `src/lib/solar.ts`, using Europe/Madrid local time.
- Geometry: cast rays from multiple sample points across each pavement, not merely a single centreline.
- Building heights: use measured values where available; otherwise mark values as estimates and expose their provenance.
- Weather: retain Open-Meteo for cloud/weather context, but keep geometric direct-sun exposure separate from cloud-adjusted exposure.

## Attribution and licences

- Barcelona municipal boundary, road and 3D building data: attribute Ajuntament de Barcelona and follow the relevant CC BY 4.0 terms.
- ICGC height data: attribute Institut Cartogràfic i Geològic de Catalunya and follow CC BY 4.0.
- OpenStreetMap data, if included: © OpenStreetMap contributors, ODbL.
- Original SunnyWalk application code: copied from the user's SunnyWalk repository; this project is maintained separately.

## Important limitation

The initial boundary file is only the geographic scope. The 3D building source has now been extracted and validated locally, and a reproducible extraction pipeline is committed. The generated building GeoJSON still needs to be published to the repository and integrated into the app. The municipal topographic GeoPackage is being inspected for its street, block and pavement layers. No pavement sunlight results should be shown until those vector geometries and the per-side solar calculations have been integrated and validated.
