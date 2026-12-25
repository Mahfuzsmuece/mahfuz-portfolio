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
