/**
 * The notebook's pages on the galaxies: what is special about the light or the board there. As on the
 * pieces' pages (pages.ts), the scene is traced by the game's own engine, with the galaxy's board rule.
 */
import type { GalaxyDef } from '../level/worlds';
import type { PageBody } from './pages';

export interface GalaxyPage extends PageBody {
  /** The id of the galaxy this page is about. */
  galaxy: string;
}

export const GALAXY_PAGES: GalaxyPage[] = [
  {
    galaxy: 'beam',
    law: { en: 'One thin beam to follow', de: 'Ein dünner Strahl, dem man folgen kann' },
    text: {
      en: 'Here all light comes from lasers: a thin beam that runs dead straight until it meets something. Turn it, divide it, take its colours apart, and get each ring the light it asks for.',
      de: 'Hier kommt alles Licht aus Lasern: ein dünner Strahl, der schnurgerade läuft, bis er auf etwas trifft. Lenke ihn um, teile ihn, zerlege seine Farben und bringe jedem Ring das Licht, das er verlangt.',
    },
    wild: {
      en: 'Builders use laser beams as perfectly straight lines, to level floors and to keep tunnels on course.',
      de: 'Auf Baustellen dienen Laserstrahlen als perfekt gerade Linien, um Böden auszurichten und Tunnel auf Kurs zu halten.',
    },
    scene: {
      w: 8,
      h: 4,
      entities: [
        { type: 'laser', x: 0, y: 3 },
        { type: 'splitter', x: 3, y: 3, angle: 45 },
        { type: 'sink', x: 3, y: 0, params: { required: 0.4 } },
        { type: 'mirror', x: 6, y: 3, angle: 45 },
        { type: 'sink', x: 6, y: 0, params: { required: 0.4 } },
      ],
    },
  },
  {
    galaxy: 'glow',
    law: { en: 'Light that shines everywhere at once', de: 'Licht, das überallhin zugleich leuchtet' },
    text: {
      en: 'Lamps and sunlight fill the whole board instead of drawing a line. A ring only gets the light that falls on it, and that thins out with distance. So gather the glow with lenses and dishes, or shade what should stay dark.',
      de: 'Lampen und Sonnenlicht füllen das ganze Feld, statt eine Linie zu ziehen. Ein Ring bekommt nur das Licht, das auf ihn fällt, und das wird mit der Entfernung dünner. Sammle den Schein also mit Linsen und Schalen, oder beschatte, was dunkel bleiben soll.',
    },
    wild: {
      en: 'An overcast sky is one huge lamp that shines from every side. That is why shadows all but vanish on a cloudy day.',
      de: 'Ein bedeckter Himmel ist eine einzige riesige Lampe, die von allen Seiten leuchtet. Darum verschwinden Schatten an trüben Tagen fast ganz.',
    },
    scene: {
      w: 8,
      h: 5,
      entities: [
        { type: 'bulb', x: 1, y: 2 },
        { type: 'lens', x: 3, y: 2, params: { f: 1 } },
        { type: 'sink', x: 5, y: 2, params: { required: 0.05 } },
      ],
    },
  },
  {
    galaxy: 'echo',
    law: { en: 'The border is a mirror', de: 'Der Rand ist ein Spiegel' },
    text: {
      en: 'Light that reaches the edge of the board is not lost: it bounces back, with half its power. A ring no beam can reach directly may be one bounce away. Count the bounces, for each one halves the light.',
      de: 'Licht, das den Rand des Feldes erreicht, ist nicht verloren: Es prallt zurück, mit halber Kraft. Ein Ring, den kein Strahl direkt erreicht, ist vielleicht nur einen Abpraller entfernt. Zähle mit, denn jeder halbiert das Licht.',
    },
    wild: {
      en: 'Stand between two mirrors that face each other, in a lift for example: you see yourself again and again, a little darker each time.',
      de: 'Stell dich zwischen zwei Spiegel, die sich gegenüberhängen, etwa in einem Aufzug: Du siehst dich wieder und wieder, jedes Mal ein wenig dunkler.',
    },
    scene: {
      w: 8,
      h: 4,
      edges: 'mirror',
      entities: [
        { type: 'laser', x: 0, y: 0, angle: 45 },
        { type: 'wall', x: 3, y: 0, params: { w: 1, h: 2 } },
        { type: 'sink', x: 7, y: 0, params: { required: 0.4 } },
      ],
    },
  },
  {
    galaxy: 'loop',
    law: { en: 'Out on one side, in on the other', de: 'Auf der einen Seite hinaus, auf der anderen herein' },
    text: {
      en: 'Opposite edges are joined. Light that leaves at the top comes back in at the bottom, at the same place and still going the same way, with half its power. Left and right are joined as well, so the longest way round can be the shortest.',
      de: 'Gegenüberliegende Ränder sind verbunden. Licht, das oben hinausläuft, kommt unten wieder herein, an derselben Stelle und in derselben Richtung, mit halber Kraft. Auch links und rechts sind verbunden: Der Umweg kann der kürzeste Weg sein.',
    },
    wild: {
      en: 'Old arcade games work like this: the ship that flies off the screen returns on the far side. Astronomers have even searched the sky for signs that the universe does the same, so far without finding any.',
      de: 'Alte Arcade-Spiele funktionieren so: Das Raumschiff, das aus dem Bild fliegt, kehrt auf der anderen Seite zurück. Astronomen haben sogar am Himmel nach Anzeichen gesucht, dass das Universum es genauso macht, bisher ohne Erfolg.',
    },
    scene: {
      w: 8,
      h: 5,
      edges: 'wrap',
      entities: [
        { type: 'laser', x: 1, y: 2, angle: -45 },
        { type: 'wall', x: 4, y: 1, params: { w: 1, h: 2 } },
        { type: 'sink', x: 6, y: 2, params: { required: 0.4 } },
      ],
    },
  },
  {
    galaxy: 'rooms',
    law: { en: 'Plan the way through the house', de: 'Plane den Weg durch das Haus' },
    text: {
      en: 'These boards are whole houses. Walls stop the light and only doorways let it through, so decide first which rooms it should cross, then place the pieces. Zoom out for the floor plan, zoom in to build.',
      de: 'Diese Felder sind ganze Häuser. Wände halten das Licht auf, nur Türen lassen es durch. Überlege also zuerst, durch welche Räume es laufen soll, und setze dann die Teile. Zoome hinaus für den Grundriss und hinein zum Bauen.',
    },
    wild: {
      en: 'Some buildings catch sunlight on the roof with mirrors and lead it down shafts to rooms that have no window.',
      de: 'Manche Gebäude fangen Sonnenlicht mit Spiegeln auf dem Dach ein und leiten es durch Schächte in Räume ohne Fenster.',
    },
    scene: {
      w: 11,
      h: 7,
      entities: [
        { type: 'wall', x: 5, y: 0, params: { w: 1, h: 1 } },
        { type: 'wall', x: 5, y: 2, params: { w: 1, h: 5 } },
        { type: 'wall', x: 0, y: 3, params: { w: 2, h: 1 } },
        { type: 'wall', x: 3, y: 3, params: { w: 2, h: 1 } },
        { type: 'wall', x: 6, y: 3, params: { w: 2, h: 1 } },
        { type: 'wall', x: 9, y: 3, params: { w: 2, h: 1 } },
        { type: 'laser', x: 0, y: 5 },
        { type: 'mirror', x: 2, y: 5, angle: 45 },
        { type: 'mirror', x: 2, y: 1, angle: 45 },
        { type: 'mirror', x: 8, y: 1, angle: 135 },
        { type: 'sink', x: 8, y: 5 },
      ],
    },
  },
  {
    galaxy: 'eclipse',
    law: { en: 'Save light by day, spend it at night', de: 'Tags Licht sparen, nachts ausgeben' },
    text: {
      en: 'Every board has a day and a night, and one layout has to solve both. Lasers shine by day only. A moonstone gathers the light that falls on it by day and sends it out at night as one beam, the way its tip points. A sunstone does the opposite: it gathers light at night and gives back half of it the next day.',
      de: 'Jedes Feld hat einen Tag und eine Nacht, und ein Aufbau muss für beide reichen. Laser leuchten nur am Tag. Ein Mondstein sammelt am Tag das Licht, das auf ihn fällt, und schickt es nachts als einen Strahl hinaus, dorthin, wohin seine Spitze zeigt. Ein Sonnenstein macht es umgekehrt: Er sammelt nachts Licht und gibt am nächsten Tag die Hälfte davon zurück.',
    },
    wild: {
      en: 'The glowing stars on a bedroom ceiling do much the same: they soak up light while the lamp is on and give it back in the dark.',
      de: 'Die Leuchtsterne an der Zimmerdecke machen fast dasselbe: Sie saugen Licht auf, solange die Lampe brennt, und geben es im Dunkeln wieder ab.',
    },
    scene: {
      w: 9,
      h: 4,
      dayNight: true,
      entities: [
        { type: 'laser', x: 0, y: 1 },
        { type: 'splitter', x: 3, y: 1, angle: 45 },
        { type: 'sink', x: 3, y: 0, phase: 'day', params: { required: 0.4 } },
        { type: 'mirror', x: 7, y: 1, angle: 135 },
        { type: 'moonstone', x: 7, y: 3, angle: 180 },
        { type: 'sink', x: 1, y: 3, phase: 'night', params: { required: 0.4 } },
      ],
    },
  },
];

/** A galaxy's page becomes readable when the galaxy opens. */
export function openGalaxyPages(galaxies: GalaxyDef[], galaxyOpen: (g: GalaxyDef) => boolean): GalaxyPage[] {
  const open = new Set(galaxies.filter((g) => galaxyOpen(g)).map((g) => g.id));
  return GALAXY_PAGES.filter((p) => open.has(p.galaxy));
}
