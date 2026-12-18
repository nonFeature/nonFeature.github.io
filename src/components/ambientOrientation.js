const clamp = value => Math.max(-1, Math.min(1, value));
const difference = (value, baseline) => ((value - baseline + 540) % 360) - 180;

export function createTiltMapper() {
  let baseline;
  return {
    reset() { baseline = undefined; },
    read(beta, gamma, angle = 0) {
      if (!Number.isFinite(beta) || !Number.isFinite(gamma) || !Number.isFinite(angle)) return null;
      if (!baseline || baseline.angle !== angle) {
        baseline = { beta, gamma, angle };
        return { x: 0, y: 0 };
      }
      const pitch = difference(beta, baseline.beta);
      const roll = difference(gamma, baseline.gamma);
      const radians = angle * Math.PI / 180;
      const x = clamp((roll * Math.cos(radians) + pitch * Math.sin(radians)) / 20);
      // Forward/back tilt needs less travel than sideways roll on a handheld screen.
      const y = clamp((pitch * Math.cos(radians) - roll * Math.sin(radians)) / 12);
      return { x: Math.abs(x) < .005 ? 0 : x, y: Math.abs(y) < .005 ? 0 : y };
    },
  };
}
