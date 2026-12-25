# Md Mahfuzur Rahman

[View the portfolio](https://mahfuzsmuece.github.io/mahfuz-portfolio/)

This GitHub Pages site runs directly from the repository root. Open `index.html` or serve the folder locally with `python -m http.server 8080 --bind 127.0.0.1`. There is no build step or third-party script dependency.

## Photonic interconnect

A 108-second interactive tour follows a GPU result over a wavelength-division multiplexed optical link. [See the 25-fiber ribbon](https://mahfuzsmuece.github.io/mahfuz-portfolio/#wdm), [follow one laser](https://mahfuzsmuece.github.io/mahfuz-portfolio/#power) or [inspect energy per bit](https://mahfuzsmuece.github.io/mahfuz-portfolio/#energy). The nine navigation controls jump to groups of shots. The arrow keys move between individual views. Drag to orbit, double-click to reset or select **Follow 64 B** for the data trace.

The projection uses 196 active 200 Gb/s channels, with eight wavelengths per fiber and four unused slots in the final fiber. Its 39.2 Tb/s one-way raw capacity matches the numerical peak of [GH200 HBM3e memory bandwidth](https://docs.nvidia.com/dccpu/grace-perf-tuning-guide/). Achievable payload and power depend on the complete design. See the in-viewer sources for assumptions and the distinction between system estimates and the [simulated NMC–HCVW link](https://opg.optica.org/jlt/abstract.cfm?uri=jlt-44-23-10291).

- `index.html`, `styles.css` and `script.js` contain site navigation and portfolio content.
- `link.js` and `tour.css` control the viewer, power readouts and animations.
- `link-model.js` holds compressed Blender geometry, stage losses, paths and shaders.
- `photonic-link.jpg` and `photonic-link.mp4` provide the poster and fallback video.

## Cleanroom Process Flows

[Open the gallery](https://mahfuzsmuece.github.io/mahfuz-portfolio/#fabrication) to watch the full MOSFET (3:36), HBT (3:48) and broad-area laser (3:48) films. Play all runs for 11:12. Each film has five chapter shortcuts and selectable English captions. Escape returns to the gallery.

The films folder contains a 1080p H.264/AAC MP4, JPEG poster, small silent preview and English WebVTT file for each device. The complete movies load on demand. Hover previews respect reduced motion and data saver preferences. Without JavaScript each poster links to the corresponding movie.

Serve the site over HTTP for captions and seeking. The player and chapter times are in `films.js` and the gallery styling is in `films.css`. When updating a cut, check the thumbnail, duration, chapter times and caption track against the new movie.
