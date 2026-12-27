export function clamp(value, limit) {
  return Math.max(-limit, Math.min(limit, value));
}

export function projectTilt(beta, gamma, orientation) {
  const radians = orientation * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const horizontal = gamma * 0.32;
  const vertical = beta * 0.32;
  return {
    x: clamp(horizontal * cos + vertical * sin, 8),
    y: clamp(vertical * cos - horizontal * sin, 8),
  };
}
