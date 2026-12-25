# Md Mahfuzur Rahman

[View the portfolio](https://mahfuzsmuece.github.io/mahfuz-portfolio/)

This GitHub Pages site runs directly from the repository root. Open `index.html` or serve the folder locally with `python -m http.server 8080 --bind 127.0.0.1`. There is no build step or third-party script dependency.

## Photonic interconnect

The 84-second tour shows two independent compute packages joined by an external four-fiber ribbon. Each package carries a CPU, a GPU and local HBM on an upper electrical interposer. Silicon guides and NMCs connect the optical layers within each package. Select a route in the top viewer to trace a block and see rates in bits and bytes per second. A bonded continuous-wave laser feeds four TX rings through an integrated 1x4 splitter. Only the modulated signals travel in fibers. [Follow a 64-byte transfer](https://mahfuzsmuece.github.io/mahfuz-portfolio/#transfer) to trace the data across the entire model. [Open the NMC and HCVW detail](https://mahfuzsmuece.github.io/mahfuz-portfolio/#nmc) to see the integrated silicon–air facets and the four air holes around each silicon guiding region. Cyan represents optical signals and amber represents electrical signals. The research figures below the tour describe the simulated vertical interconnect. Dimensions and motion in the model are illustrative.

Choose one of the fourteen tour stages or nine 64-byte transfer steps, or use the arrow keys while a control is focused. Drag the 3D model to orbit, double-click to reset the view, or press Play to resume the tour. Escape closes the expanded view. The site pauses playback while the model is offscreen and respects reduced motion preferences.

- `index.html`, `styles.css` and `script.js` contain the portfolio and site navigation.
- `tour.css` lays out the viewer and its controls.
- `link.js` handles WebGL rendering, camera moves, annotations, stage descriptions and video playback.
- `link-model.js` contains compressed geometry exported from Blender, the materials, shaders and camera path.
- `photonic-link.jpg` and `photonic-link.mp4` provide the poster and 720p video fallback. The video is requested when the interactive renderer is unavailable.
- `Md_Mahfuzur_Rahman_Resume.pdf` is the downloadable résumé.

## Parallel links and optical power

[Scale the link](https://mahfuzsmuece.github.io/mahfuz-portfolio/#parallel) to 49 four-lane groups. At 200 Gb/s per lane, 196 lanes would match the 39.2 Tb/s aggregate local HBM reference as a one-way raw rate. [Compare areas](https://mahfuzsmuece.github.io/mahfuz-portfolio/#density) to see why the projected bandwidth per area of the vertical connections differs from a complete endpoint.

Follow [power through the transmitter](https://mahfuzsmuece.github.io/mahfuz-portfolio/#power) and [loss at the receiver](https://mahfuzsmuece.github.io/mahfuz-portfolio/#loss). The example uses 0.311 dB per vertical link from the isolated simulation at 1550 nm in [Table II](https://opg.optica.org/jlt/abstract.cfm?uri=jlt-44-23-10291). Laser, taper, splitter, modulator, fiber, ring and receiver specifications are illustrative.

## Route values

The [optical example](https://mahfuzsmuece.github.io/mahfuz-portfolio/#bottleneck) compares one and two UCIe ×16 ports at 32 GT/s per endpoint. Four external 200 Gb/s fibers yield an 800 Gb/s raw optical ceiling. With one port, the complete path carries up to 512 Gb/s before overhead. With two ports, the optical side limits the path to 800 Gb/s. A fixed 1 mm² interface area is an example for comparing density.

The local routes show [GH200 memory bandwidth](https://docs.nvidia.com/dccpu/grace-perf-tuning-guide/) and [NVLink-C2C peak rates](https://developer.nvidia.com/blog/nvidia-grace-hopper-superchip-architecture-in-depth/) for context. They are independent of the optical design. The signal values fold assumed device characteristics and the isolated simulated vertical loss into an illustrative power budget.

## Cleanroom Process Flows

[Open the gallery](https://mahfuzsmuece.github.io/mahfuz-portfolio/#fabrication) to watch the full MOSFET (3:36), HBT (3:48) and broad-area laser (3:48) films. Play all runs for 11:12. Each film has five chapter shortcuts and selectable English captions. Escape returns to the gallery.

The films folder contains a 1080p H.264/AAC MP4, JPEG poster, small silent preview and English WebVTT file for each device. The complete movies load on demand. Hover previews respect reduced motion and data saver preferences. Without JavaScript each poster links to the corresponding movie.

Serve the site over HTTP for captions and seeking. The player and chapter times are in `films.js` and the gallery styling is in `films.css`. When updating a cut, check the thumbnail, duration, chapter times and caption track against the new movie.
