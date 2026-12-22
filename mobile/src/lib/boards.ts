export const BOARDS = [
  { key: "cbse", name: "CBSE", full: "Central Board of Secondary Education", ready: true },
  { key: "icse", name: "ICSE", full: "Council for the Indian School Certificate Examinations", ready: false },
  { key: "state", name: "State boards", full: "Maharashtra, Karnataka, Tamil Nadu and more", ready: false },
  { key: "igcse", name: "Cambridge IGCSE", full: "International", ready: false },
] as const;
export const CLASSES = [6, 7, 8, 9, 10, 11, 12];
