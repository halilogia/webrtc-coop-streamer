// JPEG fallback frame size for a quality preset's scaleResolutionDownBy.
function screencastSize(viewport, scale) {
  const s = Number.isFinite(scale) && scale >= 0.5 && scale <= 3 ? scale : 1.333;
  return { maxWidth: Math.round(viewport.width / s), maxHeight: Math.round(viewport.height / s) };
}

module.exports = { screencastSize };
