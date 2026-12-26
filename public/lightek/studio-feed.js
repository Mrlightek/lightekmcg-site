(() => {
  const videos = Array.from(document.querySelectorAll("video"));
  const pauseAll = except => videos.forEach(video => { if (video !== except) video.pause(); });
  videos.forEach(video => video.addEventListener("play", () => pauseAll(video)));
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting || entry.intersectionRatio < 0.75) entry.target.pause();
      });
    }, { threshold: [0, 0.75] });
    videos.forEach(video => observer.observe(video));
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden) pauseAll(); });
  window.addEventListener("pagehide", () => pauseAll());
})();
