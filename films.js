// Each film has its own full-resolution source, optional captions and muted sample.
(() => {
  'use strict';
  const gallery = document.querySelector('#fabrication');
  const dialog = gallery.querySelector('.film-player');
  // The anchors remain direct MP4 links in browsers without modal support.
  if (typeof dialog.showModal !== 'function') return;
  const cards = [...gallery.querySelectorAll('[data-film]')];
  const all = gallery.querySelector('.film-all');
  const screen = dialog.querySelector('.film-screen');
  const cc = dialog.querySelector('.film-cc');
  const captionRow = dialog.querySelector('.film-transcript');
  const separateCaptions = CSS.supports('selector(video::cue)');
  const chapters = dialog.querySelector('.film-chapters');
  const message = dialog.querySelector('.film-message');
  const titles = cards.map(card => card.querySelector('h3').textContent);
  const stops = {
    'mosfet': [[0,'Origins'],[18,'Gate control'],[42,'Wafer prep'],[60,'Four masks'],[168,'Probing'],[180,'Lab results']],
    'hbt': [[0,'Origins'],[25,'Band diagram'],[54,'Emitter mesa'],[138,'Contacts'],[186,'Probe test'],[204,'Lab results']],
    'ba-laser': [[0,'Diode lasers'],[18,'Quantum wells'],[54,'Top contact'],[114,'Thinning'],[174,'Test setup'],[186,'Lab results']]
  };
  const timecode = seconds => Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2,'0');
  const allowPreview = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
  let sample = null, timer = 0;
  let current = 0, playAll = false, captions = false, origin = null, generation = 0;

  function stopPreview() {
    clearTimeout(timer);
    if (!sample) return;
    sample.parentElement.classList.remove('previewing');
    sample.pause();
    sample = null;
  }

  function startPreview(card) {
    stopPreview();
    if (!allowPreview.matches || navigator.connection?.saveData || dialog.open) return;
    timer = setTimeout(() => {
      if (!card.matches(':hover') || document.hidden || dialog.open) return;
      const clip = card.querySelector('video');
      sample = clip;
      clip.muted = true;
      if (!clip.src) clip.src = 'films/' + card.dataset.film + '-preview.mp4';
      clip.currentTime = 0;
      clip.play().then(() => {
        if (sample === clip) clip.parentElement.classList.add('previewing');
      }).catch(() => { /* Keep the film still when autoplay is unavailable. */ });
    }, 180);
  }

  // Keep the lab figures unobstructed. Native captions remain available in
  // fullscreen, Picture in Picture, and browsers without cue styling.
  function displayCue() {
    const track = screen.textTracks[0];
    const detached = document.fullscreenElement || document.pictureInPictureElement ||
      screen.webkitDisplayingFullscreen || screen.webkitPresentationMode === 'picture-in-picture';
    const showRow = separateCaptions && !detached && track?.mode === 'showing' && dialog.open;
    dialog.classList.toggle('captioned', Boolean(showRow));
    captionRow.hidden = !showRow;
    captionRow.textContent = showRow ? Array.from(track.activeCues || [], cue => cue.text).join(' ') : '';
  }
  document.addEventListener('fullscreenchange', displayCue);
  ['enterpictureinpicture','leavepictureinpicture','webkitbeginfullscreen','webkitendfullscreen','webkitpresentationmodechanged']
    .forEach(type => screen.addEventListener(type, displayCue));

  function syncCaptions() {
    if (!screen.textTracks.length) return;
    captions = screen.textTracks[0].mode === 'showing';
    cc.setAttribute('aria-pressed', String(captions));
    displayCue();
  }
  function setCaptions(on) {
    if (!screen.textTracks.length) return;
    screen.textTracks[0].mode = on ? 'showing' : 'disabled';
    syncCaptions();
  }
  cc.addEventListener('click', () => setCaptions(!captions));
  screen.textTracks.addEventListener('change', syncCaptions);

  function highlightChapter() {
    let selected = 0;
    const times = stops[cards[current].dataset.film];
    for (let i = 1; i < times.length; i++) {
      if (screen.currentTime >= times[i][0]) selected = i;
    }
    [...chapters.children].forEach((button, i) => {
      if (selected === i) button.setAttribute('aria-current','time');
      else button.removeAttribute('aria-current');
    });
  }

  function play() {
    const id = generation;
    screen.play().catch(error => {
      if (id !== generation || !dialog.open || error.name !== 'NotAllowedError') return;
      message.textContent = 'Press play in the video to continue.';
      message.hidden = false;
    });
  }

  function loadFilm(index) {
    generation++;
    screen.pause();
    current = (index + cards.length) % cards.length;
    const card = cards[current];
    const key = card.dataset.film;
    const preferCaptions = captions;
    dialog.querySelector('#film-title').textContent = titles[current];
    dialog.querySelector('.film-number').textContent = '0' + (current + 1) + ' / 03';
    dialog.querySelector('.film-prev').title = 'Previous film · ' + titles[(current + cards.length - 1) % cards.length];
    dialog.querySelector('.film-next').title = 'Next film · ' + titles[(current + 1) % cards.length];
    message.hidden = true;
    cc.hidden = false;
    screen.poster = card.querySelector('img').src;
    screen.src = card.href;
    const track = document.createElement('track');
    track.kind = 'captions';
    track.label = 'English';
    track.srclang = 'en';
    track.src = 'films/' + key + '.vtt?v=lab1';
    track.addEventListener('error', () => { if (track.isConnected) cc.hidden = true; });
    track.addEventListener('cuechange', displayCue);
    screen.replaceChildren(track);
    setCaptions(preferCaptions);
    chapters.replaceChildren(...stops[key].map(([seconds, label]) => {
      const button = document.createElement('button');
      button.type = 'button';
      const stamp = document.createElement('time');
      stamp.dateTime = 'PT' + seconds + 'S';
      stamp.textContent = timecode(seconds);
      button.append(stamp, label);
      button.addEventListener('click', () => {
        screen.currentTime = seconds;
        highlightChapter();
        play();
      });
      return button;
    }));
    highlightChapter();
    play();
  }

  function open(index, from, series = false) {
    stopPreview();
    playAll = series;
    origin = from;
    document.documentElement.classList.add('film-open');
    dialog.showModal();
    loadFilm(index);
  }

  screen.addEventListener('playing', () => { message.hidden = true; });
  screen.addEventListener('timeupdate', highlightChapter);
  screen.addEventListener('ended', () => {
    if (dialog.open && playAll && current + 1 < cards.length) loadFilm(current + 1);
  });
  screen.addEventListener('error', () => {
    if (!dialog.open || !screen.error) return;
    const link = document.createElement('a');
    link.href = cards[current].href;
    link.textContent = 'Open the MP4';
    message.replaceChildren('The player couldn’t load the film. ', link);
    message.hidden = false;
  });
  dialog.querySelector('.film-prev').addEventListener('click', () => loadFilm(current - 1));
  dialog.querySelector('.film-next').addEventListener('click', () => loadFilm(current + 1));
  dialog.querySelector('.film-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    generation++;
    screen.pause();
    displayCue();
    screen.removeAttribute('src');
    screen.replaceChildren();
    screen.load();
    playAll = false;
    document.documentElement.classList.remove('film-open');
    origin?.focus({preventScroll:true});
  });
  cards.forEach((card, i) => {
    card.setAttribute('aria-haspopup', 'dialog');
    card.addEventListener('pointerenter', () => startPreview(card));
    card.addEventListener('pointerleave', stopPreview);
    card.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
      event.preventDefault();
      open(i, card);
    });
  });
  all.addEventListener('click', () => open(0, all, true));
  all.hidden = false;
  allowPreview.addEventListener('change', stopPreview);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopPreview(); });
  // Avoid decoding a preview that scrolled out from under a stationary pointer.
  if ('IntersectionObserver' in window) {
    const visibility = new IntersectionObserver(entries => {
      if (entries.some(entry => !entry.isIntersecting && entry.target.contains(sample))) stopPreview();
    });
    cards.forEach(card => visibility.observe(card));
  }
  window.addEventListener('pagehide', () => { stopPreview(); screen.pause(); });
})();
