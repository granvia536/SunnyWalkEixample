# Geographic data sources and method

This project requires real street, block, pavement and building geometry. The original SunnyWalk corridor model is not a suitable substitute for district-wide geometry.

## Neighbourhood boundaries

- Publisher: Ajuntament de Barcelona.
- Dataset: [Unitats administratives de la ciutat de Barcelona](https://opendata-ajuntament.barcelona.cat/data/es/dataset/20170706-districtes-barris).
- Official dataset licence: CC BY 4.0.
- The initial `public/data/neighbourhoods.geojson` is a three-feature extract from the Barcelona boundary shapefiles converted to GeoJSON by [martgnz/bcn-geodata](https://github.com/martgnz/bcn-geodata). That repository identifies Ajuntament de Barcelona / CartoBCN as the source and CC-BY as the source licence; its boundary conversion is dated 2020. Treat this as a provisional boundary layer pending replacement/verification against the current official GeoJSON distribution.

## Street and block geometry

Preferred source: Ajuntament de Barcelona's [base road map](https://datos.gob.es/en/catalogo/l01080193-mapa-base-de-viabilidad-de-la-ciudad-de-barcelona), which describes block facade outlines, parks, pavements and road separators. The municipal [street gazetteer](https://datos.gob.es/es/catalogo/l01080193-callejero-de-la-ciudad-de-barcelona) supplies official street names. These layers should be used to establish street segments, intersections, block IDs and pavement edges.

OpenStreetMap can supplement missing topology and names. If used, attribute OpenStreetMap contributors and comply with the ODbL share-alike requirements: https://www.openstreetmap.org/copyright.

## Building heights

Preferred source: Ajuntament de Barcelona's 2026 *Model Tridimensional d'edificacions CAD 3D*, published 26 May 2026, with separate 3D DWG downloads for L'Antiga Esquerra de l'Eixample, La Nova Esquerra de l'Eixample and Sant Antoni. The dataset is listed under CC BY 4.0.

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

The initial boundary file is only the geographic scope. It does not yet contain street-level or building-height data, and it must not be used to claim pavement sunlight results. Those calculations become meaningful only after the street/block and building datasets have been added and validated.
