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
- [ ] Street centre-lines and block selection geometry.
- [x] 2026 municipal 3D building package retrieved by GitHub Actions, integrity-checked and extracted.
- [x] Three neighbourhood-specific building GeoJSON layers committed to the repository (39,329 source mesh objects).
- [x] Reproducible SLPK extraction script and extraction manifest committed.
- [ ] Explicit sidewalk ways and derived block polygons imported from OpenStreetMap.
- [ ] Per-pavement solar ray tracing.
- [ ] Per-pavement solar ray tracing.
- [ ] Interactive district map and street/block inspector.
- [ ] Android/PWA build verification.

The original single-corridor model is retained as a reference only. Its assumed 21.5 m building height and Consell de Cent corridor geometry must not be applied to every street in Eixample.

The municipal SLPK was retrieved and processed on GitHub Actions. The resulting files are now in `public/data/buildings/`: 15,352 objects for L'Antiga Esquerra, 13,721 for La Nova Esquerra and 10,256 for Sant Antoni. Each record contains source base and top elevations and a footprint reconstructed from the lowest mesh triangles. These are source mesh objects/components, not guaranteed one feature per cadastral building. See `public/data/building-extraction-manifest.json`.

The municipal 1:1000 topographic GeoPackage download returned HTTP 403 to the GitHub runner, so it has not been imported. The current street-data pipeline uses OpenStreetMap for mapped street centre-lines, explicitly mapped sidewalk ways and derived block polygons. Sidewalk coverage may be incomplete; no pavement widths or offsets are invented. Derived block polygons are based on street centre-lines, not surveyed façade boundaries.

## Data quality

Sunlight results will distinguish measured building heights from estimated heights. Where a building height or footprint is missing, the app must disclose that limitation rather than presenting a precise-looking result as verified.

See [DATA_SOURCES.md](./DATA_SOURCES.md) for source and licensing notes.
