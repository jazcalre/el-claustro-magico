export type HouseId = 'gryffindor' | 'slytherin' | 'ravenclaw' | 'hufflepuff';
export type Status = 'pendiente' | 'confirmado' | 'rechazado';
export type AvatarChoice = 'selfie' | 'cromo';
export interface Focus { x: number; y: number; z: number }
export const DEFAULT_FOCUS: Focus = { x: 50, y: 30, z: 1.8 };

export interface Prof {
  id: string;
  name: string;
  label: string;
  house: HouseId;
  status: Status;
  silhouette: number;
  frame: number;
  slot: number;
  code: string;
  hatAnswer?: number;
  photo?: string;            // selfie original subida por el invitado
  portrait?: string;         // cromo mágico cargado por la administración
  avatar?: AvatarChoice;     // qué imagen usa como perfil
  cromoFocus?: Focus;        // encuadre del cromo cuando se recorta como avatar
  houseRevealed?: boolean;
  houseUnset?: boolean;      // en la base todavía no tiene casa asignada
  confirmedAt?: number;
}

export const LABELS = [
  'Prof. Legislación Mágica',
  'Prof. Defensa Mágica',
  'Prof. Encantos Persuasivos',
  'Prof. Runas Antiguas',
  'Prof. Sanación Mágica',
  'Prof. Transformaciones',
  'Prof. Artefactos Encantados',
  'Prof. Vuelo y Quidditch',
  'Prof. Alquimia Dulce',
];

// Nombres de ejemplo: se reemplazan desde el panel de administración.
const NAMES = ['Valentina', 'Tomás', 'Camila', 'Joaquín', 'Lucía', 'Martín', 'Sofía', 'Nicolás', 'Julieta'];
const HOUSES: HouseId[] = ['ravenclaw', 'gryffindor', 'slytherin', 'ravenclaw', 'hufflepuff', 'slytherin', 'gryffindor', 'gryffindor', 'hufflepuff'];
// Silueta (0–8, de la lámina de referencia) y marco (0–2) de cada perfil de ejemplo
export const SIL = [5, 2, 3, 4, 1, 8, 7, 6, 0];
const CODES = ['cm-7f3k', 'cm-q8d2', 'cm-m4xa', 'cm-2hrt', 'cm-v9pn', 'cm-k1zs', 'cm-b6we', 'cm-t5cy', 'cm-j3ul'];

export const seedProfs = (): Prof[] =>
  LABELS.map((label, i) => ({
    id: `p${i + 1}`,
    name: NAMES[i],
    label,
    house: HOUSES[i],
    status: 'pendiente',
    silhouette: SIL[i],
    frame: i % 3,
    slot: i,
    code: CODES[i],
  }));

export interface House {
  id: HouseId;
  name: string;
  primary: string;
  secondary: string;
  ink: string;
  trait: string;
  text: string;
}

export const HOUSE: Record<HouseId, House> = {
  gryffindor: {
    id: 'gryffindor', name: 'Gryffindor', primary: '#7a1418', secondary: '#d4a536', ink: '#fbe9c4',
    trait: 'Valor · temple · audacia',
    text: 'Corazones valientes y una tendencia preocupante a correr hacia el peligro en lugar de alejarse. Sus colores son el escarlata y el oro.',
  },
  slytherin: {
    id: 'slytherin', name: 'Slytherin', primary: '#1b4a30', secondary: '#c4c8c6', ink: '#eef2ee',
    trait: 'Ambición · astucia · determinación',
    text: 'Siempre tienen un plan, y un plan B para el plan B. Sus colores son el verde y la plata.',
  },
  ravenclaw: {
    id: 'ravenclaw', name: 'Ravenclaw', primary: '#16244f', secondary: '#b5884a', ink: '#f1e6d2',
    trait: 'Ingenio · sabiduría · curiosidad',
    text: 'Mentes inquietas con una biblioteca personal sospechosamente grande. Sus colores son el azul y el bronce.',
  },
  hufflepuff: {
    id: 'hufflepuff', name: 'Hufflepuff', primary: '#e2ae2e', secondary: '#2b2420', ink: '#2b2420',
    trait: 'Lealtad · paciencia · bondad',
    text: 'Leales hasta el final y responsables de la mejor picada de toda la fiesta. Sus colores son el amarillo y el negro.',
  },
};

export const SIL_NAMES = ['Bruja de sombrero, pelo corto', 'Pelo largo ondulado', 'Mago de traje', 'Recogido con aro', 'Mago con anteojos', 'Bruja de sombrero, pelo largo', 'Mago calvo', 'Trenza con broche', 'Pelo rizado'];
export const FRAME_NAMES = ['Óvalo con perlas', 'Óvalo con hojas', 'Óvalo con volutas'];

export const HAT_QUESTION = 'Si Hogwarts estuviera en peligro, ¿cuál sería tu primer impulso?';
export const HAT_ANSWERS = [
  'Enfrentar el peligro sin dudar.',
  'Investigar hasta descubrir el origen.',
  'Reunir a todos para protegernos.',
  'Idear un plan para tomar ventaja.',
];
/** Preguntas previas del Sombrero (solo ambientación: la casa la asigna la organización). */
export const HAT_WARMUP: { q: string; a: string[]; react: string }[] = [
  { q: '¿Qué llevarías a una noche en el Bosque Prohibido?', react: 'Mmm... buena elección...', a: [
    'Mi varita y muchas ganas de aventura.',
    'Un libro con todos los hechizos útiles.',
    'Comida para compartir con el grupo.',
    'Un mapa y un plan de escape.',
  ] },
  { q: '¿Qué te gustaría que dijera de vos tu retrato en el Gran Comedor?', react: 'Ajá... eso me dice mucho...', a: [
    'Que fue valiente cuando hacía falta.',
    'Que siempre tenía una respuesta.',
    'Que nunca dejó a nadie atrás.',
    'Que consiguió todo lo que se propuso.',
  ] },
];
export const HAT_LINES = ['Mmm... interesante...', 'Veo grandes habilidades en vos...', '¡Ya sé dónde pertenecés!'];

// 21:30 en Buenos Aires (UTC−3) = 00:30 UTC del 26/12/2026
export const EVENT_TIME = Date.UTC(2026, 11, 26, 0, 30, 0);
export const WHATSAPP = 'https://chat.whatsapp.com/LWMWnkknUR8G34SArgzfIT?s=cl&p=i&iam=2';
export const MOTTO = 'Nueve profesores. Cuatro casas. Una noche mágica.';

// Posiciones simbólicas en el mapa (coordenadas del dibujo de 1000 px), y hacia dónde caminan.
export const SLOTS: { x: number; y: number; a: number }[] = [
  { x: 330, y: 300, a: 20 },
  { x: 250, y: 420, a: -10 },
  { x: 470, y: 205, a: 40 },
  { x: 600, y: 300, a: 25 },
  { x: 470, y: 470, a: 5 },
  { x: 760, y: 330, a: 55 },
  { x: 870, y: 420, a: 80 },
  { x: 690, y: 500, a: 10 },
  { x: 580, y: 560, a: -20 },
];

export interface Comment { id?: string; by: string; text: string; re?: string }   // re: comentario al que responde
export interface Post {
  id: string;
  by: string;
  media: { type: 'image' | 'video'; src: string; original?: Blob }[];   // original: solo al publicar, para el álbum de Google Fotos
  text: string;
  ago: string;
  t: number;
  likes: string[];
  comments: Comment[];
  local?: boolean;
  oficial?: string;          // comunicado del Ministerio: a dónde lleva ("copa" o "copa/m1")
}

/** Dirección de la fiesta (solo se muestra a invitados con su enlace personal). */
export const ADDRESS = 'Ernesto Sábato 1352, Neuquén';
export const MAPS_URL = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(ADDRESS + ', Argentina');
