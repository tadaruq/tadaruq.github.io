(() => {
  const artwork = new URL('icons/portrait-media.jpg', document.baseURI).href;
  window.tarifiSetMedia = (title, album) => {
    if (!('mediaSession' in navigator) || typeof MediaMetadata !== 'function') return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist: 'عبد العزيز الطريفي',
      album,
      artwork: [{src: artwork, sizes: '640x640', type: 'image/jpeg'}]
    });
  };
})();
