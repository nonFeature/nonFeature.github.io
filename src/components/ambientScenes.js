// All scenes share an orthographic view, matte materials and side lighting.
const rectangle = (x, y, width, height) => [
  [x, y], [x + width, y], [x + width, y + height], [x, y + height],
];

export const AMBIENT_SCENES = {
  main: [
    {
      points: rectangle(-11, -5, 25, 13),
      depth: .24, level: -.45, bevel: 0, parallaxDepth: 1,
    },
  ],
  projects: [
    // Equal-width treads form a stair flight rather than nested framed panels.
    // Walls overlap the support by .2; the .6 rear margin covers sliding.
    { points: rectangle(-4.5, -3, 9.3, 7), depth: 1.25, level: -2.25, bevel: 0, parallaxDepth: .45 },
    { points: rectangle(-1.7, -3, 5.9, 7), depth: 1.6, level: -1.2, bevel: 0, parallaxDepth: .72 },
    { points: rectangle(1.1, -3, 2.5, 7), depth: 1.6, level: .2, bevel: 0, parallaxDepth: 1 },
  ],
  docs: [
    { points: rectangle(-10, -5, 20, 12), depth: .07, level: -.8, angle: -.035 },
    { points: rectangle(-8.8, -4, 20, 12), depth: .07, level: -.1, angle: .02 },
    { points: rectangle(-7.6, -3, 20, 12), depth: .07, level: .6, angle: .065 },
  ],
  contact: [
    { points: [[-11,-7],[-2,-7],[-4,1],[-12,-1]], depth: .25, level: -.6 },
    { points: [[2,3],[12,1],[15,8],[6,10]], depth: .36, level: -.3 },
    { points: [[-8,9],[-1,5],[3,11],[-4,14]], depth: .18, level: -.7 },
  ],
};
