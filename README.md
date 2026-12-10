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
- [ ] Street and block geometry.
- [x] 2026 municipal 3D building package received, integrity-tested and extracted for the three target neighbourhoods.
- [x] Reproducible SLPK extraction script and extraction manifest committed.
- [ ] Generated building GeoJSON deployed to the repository and integrated into the app.
- [ ] Pavement polygons and street-side geometry extracted from the municipal 1:1000 topographic GeoPackage.
- [ ] Per-pavement solar ray tracing.
- [ ] Interactive district map and street/block inspector.
- [ ] Android/PWA build verification.

The original single-corridor model is retained as a reference only. Its assumed 21.5 m building height and Consell de Cent corridor geometry must not be applied to every street in Eixample.

The supplied municipal SLPK has been inspected and processed locally. The extraction produced 39,329 source 3D mesh objects across the three neighbourhoods (15,352 / 13,721 / 10,256). Each record carries the source base and top elevations and a footprint reconstructed from the lowest mesh triangles. These are source mesh objects, not a guarantee of one feature per cadastral building. See `public/data/building-extraction-manifest.json`. The GitHub Actions import workflow attempts to retrieve the source from the supplied WeTransfer link and publish the extracted GeoJSON without requiring a local download.

## Data quality

Sunlight results will distinguish measured building heights from estimated heights. Where a building height or footprint is missing, the app must disclose that limitation rather than presenting a precise-looking result as verified.

See [DATA_SOURCES.md](./DATA_SOURCES.md) for source and licensing notes.
