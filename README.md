# Md Mahfuzur Rahman

[View the portfolio](https://mahfuzsmuece.github.io/mahfuz-portfolio/)

This GitHub Pages site runs directly from the repository root. Open `index.html` or serve the folder locally with `python -m http.server 8080 --bind 127.0.0.1`. There is no build step or third-party script dependency.

## Photonic interconnect

The 108-second [Light path](https://mahfuzsmuece.github.io/mahfuz-portfolio/#light) animation follows a GPU result over a wavelength-division multiplexed optical link. [See the 25 silicon waveguides](https://mahfuzsmuece.github.io/mahfuz-portfolio/#wdm), [follow one laser](https://mahfuzsmuece.github.io/mahfuz-portfolio/#power) or [inspect energy per bit](https://mahfuzsmuece.github.io/mahfuz-portfolio/#energy). Select a rate on the 3D model to follow the corresponding data path. The nine navigation controls jump to groups of shots. The arrow keys move between individual views. Drag to orbit, double-click to reset or select **Follow 64 B** for the data trace.

Two GPU chiplets share a [photonic interposer](https://mahfuzsmuece.github.io/mahfuz-portfolio/#bus). Its modeled 5 mm silicon bus loses 0.5 dB at 1 dB/cm and its two routing bends lose 0.1 dB each. The projected end-to-end loss is 10.022 dB, giving approximately 0.995 mW per detector from 10 mW per laser. The projection uses 196 active 200 Gb/s channels, with eight wavelengths per waveguide and four unused slots in the final waveguide. Its 39.2 Tb/s one-way raw capacity matches the numerical peak of [GH200 HBM3e memory bandwidth](https://docs.nvidia.com/dccpu/grace-perf-tuning-guide/). Achievable payload and power depend on the complete design. See the in-viewer sources for assumptions and the distinction between system estimates and the [simulated NMC–HCVW link](https://opg.optica.org/jlt/abstract.cfm?uri=jlt-44-23-10291).

The [power comparison](https://mahfuzsmuece.github.io/mahfuz-portfolio/#savings) models 49 → 37.24 W, or 1.25 → 0.95 pJ per raw bit at full load. The 11.76 W saving assumes 196 active lanes. A more efficient laser saves 1.96 W, the shorter driver and receiver connections target 3.92 W each, and tuning saves another 1.96 W. The electrical budget excludes host and memory power, UCIe, separate DSP, FEC and cooling. These are design targets. At 90% payload efficiency the same design uses about 1.06 pJ per useful bit. The [last scene](https://mahfuzsmuece.github.io/mahfuz-portfolio/#bottleneck) examines how electrical I/O can limit the optical path.

- `index.html`, `styles.css` and `script.js` contain site navigation and portfolio content.
- `link.js` and `tour.css` control the viewer, power readouts and animations.
- `link-model.js` holds compressed Blender geometry, stage losses, paths and shaders.
- `photonic-link.jpg` and `photonic-link.mp4` provide the poster and fallback video.

## Cleanroom Process Flows

[Open the gallery](https://mahfuzsmuece.github.io/mahfuz-portfolio/#fabrication) to watch the full MOSFET (3:36), HBT (3:48) and broad-area laser (3:48) films. Play all runs for 11:12. Each film has five chapter shortcuts and selectable English captions. Escape returns to the gallery.

The films folder contains a 1080p H.264/AAC MP4, JPEG poster, small silent preview and English WebVTT file for each device. The complete movies load on demand. Hover previews respect reduced motion and data saver preferences. Without JavaScript each poster links to the corresponding movie.

Serve the site over HTTP for captions and seeking. The player and chapter times are in `films.js` and the gallery styling is in `films.css`. When updating a cut, check the thumbnail, duration, chapter times and caption track against the new movie.
