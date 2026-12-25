# Md Mahfuzur Rahman

[View the portfolio](https://mahfuzsmuece.github.io/mahfuz-portfolio/)

This GitHub Pages site runs directly from the repository root. Open `index.html` or serve the folder locally with `python -m http.server 8080 --bind 127.0.0.1`. There is no build step or third-party script dependency.

## Photonic interconnect

The 36-second tour shows an illustrative GPU-to-GPU link. Cyan represents optical signals and amber represents electrical signals. The research figures below the tour describe the simulated vertical interconnect. Dimensions and motion in the model are illustrative.

Choose one of the six stages, or use the arrow keys while a control is focused. Drag the 3D model to orbit, double-click to reset the view, or press Play to resume the tour. Escape closes the expanded view. The site pauses playback while the model is offscreen and respects reduced motion preferences.

- `index.html`, `styles.css` and `script.js` contain the portfolio and site navigation.
- `tour.css` lays out the viewer and its controls.
- `link.js` handles WebGL rendering, camera moves, annotations, stage descriptions and video playback.
- `link-model.js` contains compressed geometry exported from Blender, the materials, shaders and camera path.
- `photonic-link.jpg` and `photonic-link.mp4` provide the poster and 720p video fallback. The video is requested only if the browser cannot run the 3D model or a visitor opens the file directly.
- `Md_Mahfuzur_Rahman_Resume.pdf` is the downloadable résumé.

## Cleanroom Process Flows

[Open the gallery](https://mahfuzsmuece.github.io/mahfuz-portfolio/#fabrication) to watch the full MOSFET (3:36), HBT (3:48) and broad-area laser (3:48) films. Play all runs for 11:12. Each film has six chapter shortcuts and selectable English captions. Escape returns to the gallery.

The Lab results shortcut opens a brief view of the original report figures. The MOSFET film at 3:00 shows the example I–V photograph from Figure 28. The HBT film at 3:24 shows the curve tracer and current gain table for reference sample 1312. The broad-area laser film at 3:06 shows the optical plot for reference bar 136-3 alongside an electrical curve whose bar is unspecified.

The films folder contains a 1080p H.264/AAC MP4, JPEG poster, small silent preview and English WebVTT file for each device. The complete movies load on demand. Hover previews respect reduced motion and data saver preferences. Without JavaScript each poster links to the corresponding movie.

Serve the site over HTTP for captions and seeking. The player and chapter times are in `films.js` and the gallery styling is in `films.css`. When updating a cut, check the thumbnail, duration, chapter times and caption track against the new movie.
