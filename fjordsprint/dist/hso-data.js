/** Oslo universitetssykehus HF campus directory for Fjordsprint.
 * All other hospitals have been removed per user direction.
 * Locations are playful mountain landmarks, NOT geographic or building replicas. */
export const HSO_DATE = '2026-12-19';
export const LOGO_SOURCE = 'https://www.helse-sorost.no/om-oss/media/logo-og-profilprogram';
export const HSO_SOURCE = 'https://www.oslo-universitetssykehus.no/steder/';
export const REGION_ROUTES = [
  'OSLO UNIVERSITETSSYKEHUS · NORD',
  'OSLO UNIVERSITETSSYKEHUS · SENTRUM',
  'OSLO UNIVERSITETSSYKEHUS · SYD',
];
export const PROVIDERS = {
  ous: {
    name: 'Oslo universitetssykehus HF',
    source: 'https://www.oslo-universitetssykehus.no/steder/',
  },
};

// Distribute OUS campuses across all three stages alongside Sykehuspartner branding.
const routes = [
  [
    ['Rikshospitalet', 'ous', 'modern'],
    ['Ullevål sykehus', 'ous', 'heritage'],
    ['Aker sykehus', 'ous', 'brick'],
  ],
  [
    ['Radiumhospitalet', 'ous', 'tower'],
    ['Gaustad sykehus', 'ous', 'heritage'],
    ['Ullevål sykehus', 'ous', 'heritage'],
  ],
  [
    ['Spesialsykehuset for epilepsi (SSE)', 'ous', 'coastal'],
    ['Dikemark sykehus', 'ous', 'heritage', 'Sykehusområde'],
    ['Rikshospitalet', 'ous', 'modern'],
  ],
];

export const HOSPITALS = Object.freeze(
  routes.flatMap((route, course) =>
    route.map(([name, provider, style, note], i) =>
      Object.freeze({
        id: `ous-${course}-${i}`,
        name,
        provider,
        style,
        course,
        note: note || 'Oslo universitetssykehus HF',
        q: 0.16 + (i * 0.66) / Math.max(1, route.length - 1),
      }),
    ),
  ),
);

export function hospitalsForCourse(id) {
  const index = typeof id === 'number' ? id : ['fjord', 'pass', 'aurora'].indexOf(id);
  return HOSPITALS.filter((h) => h.course === index);
}

export const DIRECTORY_NOTES = [
  {
    text: 'Alle øvrige sykehusforetak er fjernet fra løypa. Bare Oslo universitetssykehus HF og Sykehuspartner HF vises langs veien.',
    url: 'https://www.oslo-universitetssykehus.no/steder/',
  },
];
