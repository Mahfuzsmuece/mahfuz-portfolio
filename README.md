# Md Mahfuzur Rahman

[View the portfolio](https://mahfuzsmuece.github.io/mahfuz-portfolio/)

This GitHub Pages site runs directly from the repository root. Open `index.html` or serve the folder locally with `python -m http.server 8080 --bind 127.0.0.1`. There is no build step or third-party script dependency.

## Photonic interconnect

The 54-second tour shows two optical engines under a common interposer carrying two GPUs, local HBM and a CPU. A bonded continuous-wave laser feeds four TX rings through an integrated 1x4 splitter. Only the modulated signals travel in fibers. [Follow a 64-byte transfer](https://mahfuzsmuece.github.io/mahfuz-portfolio/#transfer) to trace the data across the entire model. [Open the NMC and HCVW detail](https://mahfuzsmuece.github.io/mahfuz-portfolio/#nmc) to see the integrated silicon–air facets and the four air holes around each silicon guiding region. Cyan represents optical signals and amber represents electrical signals. The research figures below the tour describe the simulated vertical interconnect. Dimensions and motion in the model are illustrative.

Choose one of the nine stages, or use the arrow keys while a control is focused. Drag the 3D model to orbit, double-click to reset the view, or press Play to resume the tour. Escape closes the expanded view. The site pauses playback while the model is offscreen and respects reduced motion preferences.

- `index.html`, `styles.css` and `script.js` contain the portfolio and site navigation.
- `tour.css` lays out the viewer and its controls.
- `link.js` handles WebGL rendering, camera moves, annotations, stage descriptions and video playback.
- `link-model.js` contains compressed geometry exported from Blender, the materials, shaders and camera path.
- `photonic-link.jpg` and `photonic-link.mp4` provide the poster and 720p video fallback. The video is requested only if the browser cannot run the 3D model or a visitor opens the file directly.
- `Md_Mahfuzur_Rahman_Resume.pdf` is the downloadable résumé.

## Link capacity

[Compare link rates](https://mahfuzsmuece.github.io/mahfuz-portfolio/#bandwidth) across 4, 8 or 16 data fibers at 25, 32, 50, 100 or 200 Gb/s. The calculator in `fabric.js` and `fabric.css` shows signaling levels, raw optical and electrical ceilings, power targets and interface density. Each route assumes symmetric UCIe endpoint provisioning. Choose a transfer size from 64 B to 1 GiB to see how many bytes travel on each fiber and the ideal serialization time. The 3D tour illustrates the four-fiber example.

## Cleanroom Process Flows

[Open the gallery](https://mahfuzsmuece.github.io/mahfuz-portfolio/#fabrication) to watch the full MOSFET (3:36), HBT (3:48) and broad-area laser (3:48) films. Play all runs for 11:12. Each film has five chapter shortcuts and selectable English captions. Escape returns to the gallery.

The films folder contains a 1080p H.264/AAC MP4, JPEG poster, small silent preview and English WebVTT file for each device. The complete movies load on demand. Hover previews respect reduced motion and data saver preferences. Without JavaScript each poster links to the corresponding movie.

Serve the site over HTTP for captions and seeking. The player and chapter times are in `films.js` and the gallery styling is in `films.css`. When updating a cut, check the thumbnail, duration, chapter times and caption track against the new movie.
