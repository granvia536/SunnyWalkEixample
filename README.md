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
- [ ] Building footprints and measured heights.
- [ ] Per-pavement solar ray tracing.
- [ ] Interactive district map and street/block inspector.
- [ ] Android/PWA build verification.

The original single-corridor model is retained as a reference only. Its assumed 21.5 m building height and Consell de Cent corridor geometry must not be applied to every street in Eixample.

## Data quality

Sunlight results will distinguish measured building heights from estimated heights. Where a building height or footprint is missing, the app must disclose that limitation rather than presenting a precise-looking result as verified.

See [DATA_SOURCES.md](./DATA_SOURCES.md) for source and licensing notes.
