# SunnyWalk Eixample

A district-wide street-sunlight explorer for Barcelona, developed as a separate project from [SunnyWalk](https://github.com/granvia536/SunnyWalk).

## Initial coverage

The first release is limited to these three neighbourhoods:

- L'Antiga Esquerra de l'Eixample
- La Nova Esquerra de l'Eixample
- Sant Antoni

The intended interface is a map with selectable streets and individual street blocks. Each block will report sunlight separately for its two pavements, using the selected date and time in Europe/Madrid.

## Development status

- [x] Separate repository created.
- [x] SunnyWalk application baseline copied without changing the original repository.
- [x] Initial three-neighbourhood boundary layer added.
- [x] Street centre-lines imported from OpenStreetMap (1,007 clipped segments).
- [x] Explicit sidewalk ways imported from OpenStreetMap (1,084 clipped segments; coverage is incomplete).
- [x] Derived block cells generated from OSM street centre-lines (340 polygons).
- [x] Municipal 3D building mesh components and heights imported (39,329 source objects).
- [x] Interactive district map with neighbourhood, street and block selection.
- [ ] Municipal surveyed façade/block and complete pavement polygons.
- [x] First-pass direct-sun ray analysis for explicitly mapped sidewalk ways on a selected street.
- [x] First-pass per-block, per-pavement daily sunlight-duration estimates (15-minute time steps; not area-weighted).
- [ ] Final Android/PWA build verification.

The district map is now the default view. The original single-corridor Consell de Cent model remains available as a reference only; its assumed 21.5 m building height and corridor geometry must not be applied to every street in Eixample.

The municipal SLPK was retrieved and processed on GitHub Actions. The resulting files are now in `public/data/buildings/`: 15,352 objects for L'Antiga Esquerra, 13,721 for La Nova Esquerra and 10,256 for Sant Antoni. Each record contains source base and top elevations and a footprint reconstructed from the lowest mesh triangles. These are source mesh objects/components, not guaranteed one feature per cadastral building. See `public/data/building-extraction-manifest.json`.

The municipal 1:1000 topographic GeoPackage download returned HTTP 403 to the GitHub runner, so it has not been imported. The current map uses 1,007 OSM street-centreline segments, 1,084 explicitly mapped sidewalk ways and 340 block cells derived from street-centreline polygonisation across the three neighbourhoods. Sidewalk coverage may be incomplete; no pavement widths or offsets are invented. Derived block cells are not surveyed façade boundaries. The district map displays these layers and exposes the data limitations. A first-pass direct-sun calculation is now available for the explicitly mapped sidewalk ways belonging to a selected street. It reports the percentage of 5 m-spaced sample points that have an unobstructed ray to the sun at the chosen Barcelona local date and time. A first-pass daily-duration calculation is now available after selecting a derived block. It filters 5 m sidewalk samples to the selected block polygon, tests direct-sun visibility at 15-minute midpoint intervals across the day, and reports average sunlit minutes per mapped sidewalk line and OSM road side. It is not area-weighted and does not estimate unrecorded pavement geometry.

## Data quality

First-pass sunlight results use the source 3D mesh heights and reconstructed footprints. They are approximate direct-beam visibility samples, not a full physical simulation: terrain elevation, vegetation, balconies, overhangs and diffuse sky light are not modelled. A mapped sidewalk line is not a surveyed pavement polygon. Where a sidewalk is absent from OSM, no result is inferred.

See [DATA_SOURCES.md](./DATA_SOURCES.md) for source and licensing notes.
