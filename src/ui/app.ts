import { sound } from '../audio/sound';
import { Campaign } from '../game/campaign';
import { Progress } from '../game/progress';
import { Session } from '../game/session';
import { BoardSaves } from '../game/boardSaves';
import { isRoomsLevel } from '../level/rooms';
import { detectLanguage, loc, onLanguageChange, setLanguage, t } from '../i18n';
import { dailyId, dailyKey, generateDaily, previousKey } from '../level/daily';
import type { LevelDef } from '../level/schema';
import { parseLevel } from '../level/validate';
import { GALAXIES, LEVELS, WORLDS } from '../levels';
import { h } from './dom';
import { GameScreen, type WinCard } from './gameScreen';
import { worldScreen } from './mapScreens';
import { universeScreen, type UniverseScreen, type UniverseView } from './universeScreen';
import type { NotebookPage } from '../notebook/pages';
import { hasNewPage, notebookScreen, pageCard, readablePages } from './notebookScreen';
import { settingsOverlay } from './settings';

type Route =
  | { name: 'menu' }
  | { name: 'map'; galaxy?: string; focus?: string }
  | { name: 'galaxies' }
  | { name: 'notebook' }
  | { name: 'world'; id: string }
  | { name: 'game'; id: string }
  | { name: 'daily'; key: string }
  | { name: 'prototype'; id: string };

/** Draft levels in prototypes/<galaxy>/ that no world lists yet, to try ideas for new galaxies. The menu lists them; they open nothing. */
const PROTOTYPES: LevelDef[] = Object.values(import.meta.glob<{ default: unknown }>('../../prototypes/*/*.json', { eager: true }))
  .map((m) => parseLevel(m.default))
  .sort((a, b) => (a.par ?? 0) - (b.par ?? 0) || a.id.localeCompare(b.id));

type Screen = {
  el: HTMLElement;
  destroy?: () => void;
  refresh?: () => void;
  /** Show another route in place, without rebuilding (the universe switching views); false if it can't. */
  show?: (route: Route) => boolean;
};

/** Screen router and app-wide state. */
export class App {
  private progress = new Progress();
  private current: Screen | null = null;
  /** The level in progress, kept across screen rebuilds (language switch). */
  private live: { id: string; session: Session; stop?: () => void } | null = null;
  /** Rooms levels left half done (docs/ROOMS-GALAXY.md). */
  private boards = new BoardSaves();
  private route: Route = { name: 'menu' };
  /** The world last opened, so the star map can centre on it. */
  private lastWorld: string | undefined;
  private modalRoot = h('div', { class: 'modal-root' });

  constructor(private root: HTMLElement) {
    const s = this.progress.data.settings;
    setLanguage(s.lang ?? detectLanguage());
    sound.enabled = s.sound;
    sound.music = s.music;
    document.documentElement.classList.toggle('reduce-motion', s.reducedMotion);
    root.append(this.modalRoot);
    // Hints and play time change without a board change: keep them when the page goes away.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.saveBoard();
    });
    onLanguageChange(() => this.go(this.route, false));
    window.addEventListener('popstate', () => this.go(this.routeFromHash(), false));
    this.go(this.routeFromHash(), false);
  }

  /** Progression over the current save. Dev builds can open everything with ?unlock. */
  private campaign(): Campaign {
    const unlockAll = import.meta.env.DEV && new URLSearchParams(location.search).has('unlock');
    return new Campaign(WORLDS, LEVELS, (id) => !!this.progress.level(id), unlockAll, GALAXIES);
  }

  private routeFromHash(): Route {
    const hash = location.hash;
    const level = hash.match(/^#\/level\/(.+)$/);
    // Dev builds can open any level directly.
    if (level && (import.meta.env.DEV || this.campaign().levelOpen(level[1])) && this.campaign().ref(level[1])) return { name: 'game', id: level[1] };
    const world = hash.match(/^#\/world\/(.+)$/);
    if (world) {
      const w = this.campaign().world(world[1]);
      if (w && this.campaign().worldOpen(w)) return { name: 'world', id: w.id };
    }
    if (hash === '#/map' || hash === '#/levels') return { name: 'map' };
    if (hash === '#/galaxies') return { name: 'galaxies' };
    const galaxy = hash.match(/^#\/map\/(.+)$/);
    if (galaxy && this.campaign().galaxy(galaxy[1])) return { name: 'map', galaxy: galaxy[1] };
    if (hash === '#/notebook') return { name: 'notebook' };
    if (hash === '#/daily') return { name: 'daily', key: dailyKey() };
    // Dev builds can open any day's puzzle.
    const d = hash.match(/^#\/daily\/(\d{4}-\d{2}-\d{2})$/);
    if (d && import.meta.env.DEV) return { name: 'daily', key: d[1] };
    const proto = hash.match(/^#\/prototype\/(.+)$/);
    if (proto && PROTOTYPES.some((l) => l.id === proto[1])) return { name: 'prototype', id: proto[1] };
    return { name: 'menu' };
  }

  private hashFor(route: Route): string {
    switch (route.name) {
      case 'map':
        return route.galaxy ? `#/map/${route.galaxy}` : '#/map';
      case 'galaxies':
        return '#/galaxies';
      case 'notebook':
        return '#/notebook';
      case 'world':
        return `#/world/${route.id}`;
      case 'game':
        return `#/level/${route.id}`;
      case 'daily':
        return '#/daily';
      case 'prototype':
        return `#/prototype/${route.id}`;
      default:
        return '#/';
    }
  }

  /** Show a route: in the current screen if it can show it in place, else on a new screen. */
  private go(route: Route, push = true): void {
    const same = JSON.stringify(route) === JSON.stringify(this.route);
    this.route = route;
    const hash = this.hashFor(route);
    if (push && location.hash !== hash) history.pushState(null, '', hash);
    if (!same && this.current?.show?.(route)) return;
    this.current?.destroy?.();
    this.current?.el.remove();
    const screen =
      route.name === 'map' || route.name === 'galaxies'
        ? this.universe()
        : route.name === 'notebook'
          ? this.notebook()
          : route.name === 'world'
          ? this.world(route.id)
          : route.name === 'game'
            ? this.game(route.id)
            : route.name === 'daily'
              ? this.daily(route.key)
              : route.name === 'prototype'
                ? this.prototype(route.id)
                : this.menu();
    this.current = screen;
    this.root.insertBefore(screen.el, this.modalRoot);
    const focusable = screen.el.querySelector<HTMLElement>('[autofocus], .btn.primary');
    focusable?.focus({ preventScroll: true });
  }

  /* ---------- Screens ---------- */

  private menu(): Screen {
    const next = this.campaign().next();
    const started = LEVELS.some((l) => this.progress.level(l.id));
    const play = h('button', { class: 'btn primary big', type: 'button', autofocus: true }, started ? t('continue') : t('play'));
    play.addEventListener('click', () => {
      sound.unlock();
      sound.play('click');
      this.go(next ? { name: 'game', id: next.level.id } : { name: 'map' });
    });
    const el = h(
      'section',
      { class: 'screen menu-screen' },
      h('div', { class: 'logo', 'aria-hidden': 'true' }, h('span', { class: 'logo-beam' }), h('span', { class: 'logo-prism' }), h('span', { class: 'logo-fan' })),
      h('h1', { class: 'title' }, t('appTitle')),
      h('p', { class: 'tagline' }, t('tagline')),
      h(
        'nav',
        { class: 'menu-actions' },
        play,
        this.dailyButton(),
        h('button', { class: 'btn', type: 'button', onclick: () => this.go({ name: 'map' }) }, t('starMap')),
        ...PROTOTYPES.map((l) => this.prototypeButton(l)),
        h('button', { class: 'btn', type: 'button', onclick: () => this.openSettings() }, t('settings')),
      ),
    );
    return { el };
  }

  /** A menu entry for a prototype level, styled like the daily puzzle's. */
  private prototypeButton(level: LevelDef): HTMLElement {
    const solved = !!this.progress.level(level.id);
    const b = h(
      'button',
      { class: `btn daily-btn ${solved ? 'solved' : ''}`, type: 'button' },
      h('span', {}, `${t('prototype')}: ${loc(level.name)}`),
      h('small', {}, solved ? t('prototypeSolved') : t('prototypeNew')),
    );
    b.addEventListener('click', () => {
      sound.unlock();
      sound.play('click');
      if (this.live?.id === level.id && this.live.session.won) this.dropLive();
      this.go({ name: 'prototype', id: level.id });
    });
    return b;
  }

  private dailyButton(): HTMLElement {
    const today = dailyKey();
    const solved = !!this.progress.level(dailyId(today));
    const streak = this.progress.streak(today, dailyId, previousKey);
    const status = solved ? t('dailySolved') : t('dailyNew');
    const b = h(
      'button',
      { class: `btn daily-btn ${solved ? 'solved' : ''}`, type: 'button' },
      h('span', {}, t('daily')),
      h('small', {}, streak > 1 ? `${status} · ${t('dailyStreak', { n: streak })}` : status),
    );
    b.addEventListener('click', () => {
      sound.unlock();
      sound.play('click');
      if (this.live?.id === dailyId(today) && this.live.session.won) this.dropLive();
      this.go({ name: 'daily', key: today });
    });
    return b;
  }

  /**
   * What the universe shows for a route: the whole universe for `galaxies`; for `map`, the galaxy
   * asked for, else the galaxy of the world last visited, else the latest open galaxy with work left,
   * centred on the world asked for or else the one last visited there.
   */
  private universeView(route: Route): UniverseView {
    if (route.name !== 'map') return {};
    const campaign = this.campaign();
    const last = campaign.world(this.lastWorld ?? '');
    const galaxy =
      campaign.galaxy(route.galaxy ?? '') ??
      campaign.galaxy(last?.galaxy ?? '') ??
      [...GALAXIES].reverse().find((g) => campaign.galaxyOpen(g) && campaign.galaxyWorlds(g).some((w) => campaign.worldOpen(w) && campaign.solvedCount(w) < campaign.total(w))) ??
      GALAXIES[0];
    return { galaxy: galaxy.id, focus: route.focus ?? (last?.galaxy === galaxy.id ? last.id : undefined) };
  }

  /** Every galaxy on one map, seen from afar or up close; switching between them moves the camera. */
  private universe(): Screen {
    let ui: UniverseScreen | null = null;
    const build = () => {
      ui?.destroy();
      ui = universeScreen({
        campaign: this.campaign(),
        progress: this.progress,
        view: this.universeView(this.route),
        onMenu: () => this.go({ name: 'menu' }),
        onView: (view) => this.go(view.galaxy ? { name: 'map', galaxy: view.galaxy } : { name: 'galaxies' }),
        onPan: (galaxy) => {
          // Panning into another galaxy names it in the address, without a history entry of its own.
          this.route = { name: 'map', galaxy };
          history.replaceState(null, '', this.hashFor(this.route));
        },
        onWorld: (w) => this.go({ name: 'world', id: w.id }),
        onNotebook: () => this.go({ name: 'notebook' }),
        notebookNew: hasNewPage(this.campaign(), this.progress),
        onSettings: () => this.openSettings(),
      });
      return ui.el;
    };
    const screen = this.rebuildOnResize(build);
    const destroy = screen.destroy;
    screen.destroy = () => {
      destroy?.();
      ui?.destroy();
    };
    screen.show = (route) => {
      if (route.name !== 'map' && route.name !== 'galaxies') return false;
      ui!.show(this.universeView(route), true);
      return true;
    };
    return screen;
  }

  private notebook(): Screen {
    const build = () =>
      notebookScreen({
        campaign: this.campaign(),
        progress: this.progress,
        onBack: () => this.go({ name: 'map' }),
        onSettings: () => this.openSettings(),
        onPage: (page) => this.openPage(page),
      });
    const screen: Screen = { el: build() };
    // Reading a page clears its "new" dot.
    screen.refresh = () => {
      const fresh = build();
      screen.el.replaceWith(fresh);
      screen.el = fresh;
    };
    return screen;
  }

  /** Show a notebook page over the current screen and mark it read. */
  private openPage(page: NotebookPage): void {
    const pages = readablePages(this.campaign());
    const i = pages.indexOf(page);
    this.progress.markPageSeen(page.piece);
    const close = () => {
      overlay.remove();
      this.current?.refresh?.();
    };
    const card = pageCard({
      page,
      previous: pages[i - 1],
      next: pages[i + 1],
      onClose: close,
      onTurn: (to) => {
        overlay.remove();
        this.openPage(to);
      },
    });
    const overlay = h('div', { class: 'overlay' }, card);
    overlay.addEventListener('click', (e) => e.target === overlay && close());
    overlay.addEventListener('keydown', (e) => e.key === 'Escape' && close());
    this.modalRoot.append(overlay);
    card.querySelector<HTMLElement>('.card-head button')?.focus();
  }

  private world(id: string): Screen {
    const campaign = this.campaign();
    const world = campaign.world(id)!;
    this.lastWorld = world.id;
    return this.rebuildOnResize(() =>
      worldScreen({
        world,
        levels: LEVELS,
        campaign: this.campaign(),
        progress: this.progress,
        onBack: () => this.go({ name: 'map' }),
        onSettings: () => this.openSettings(),
        onPage: (page) => this.openPage(page),
        onLevel: (level) => {
          if (this.live?.id === level.id && this.live.session.won) this.dropLive();
          this.go({ name: 'game', id: level.id });
        },
      }),
    );
  }

  /** Screens whose layout depends on the available space are rebuilt after resizing settles. */
  private rebuildOnResize(build: () => HTMLElement): Screen {
    const screen: Screen = { el: build() };
    let timer = 0;
    let size = { w: window.innerWidth, h: window.innerHeight };
    const onResize = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        // Ignore the address bar sliding in and out on phones (a small height change), so scrolling isn't reset.
        if (window.innerWidth === size.w && Math.abs(window.innerHeight - size.h) < 150) return;
        size = { w: window.innerWidth, h: window.innerHeight };
        const fresh = build();
        screen.el.replaceWith(fresh);
        screen.el = fresh;
      }, 150);
    };
    window.addEventListener('resize', onResize);
    screen.destroy = () => {
      clearTimeout(timer);
      window.removeEventListener('resize', onResize);
    };
    return screen;
  }

  /** The session for a level, resumed if it is the one in progress. */
  private sessionFor(level: LevelDef): Session {
    if (this.live?.id !== level.id) {
      this.dropLive();
      const session = new Session(level);
      this.live = { id: level.id, session };
      // Dev aid: ?solve applies the reference solution (screenshots, level tuning).
      if (import.meta.env.DEV && new URLSearchParams(location.search).has('solve')) session.applySolution();
      else if (isRoomsLevel(level)) {
        // Rooms levels are kept when left half done, across reloads too.
        const saved = this.boards.get(level.id);
        if (saved) session.restore(saved);
        const live = this.live;
        let timer = 0;
        const off = session.onChange(() => {
          clearTimeout(timer);
          timer = window.setTimeout(() => this.saveBoard(live), 400);
        });
        live.stop = () => {
          clearTimeout(timer);
          off();
        };
      }
    }
    return this.live.session;
  }

  /** Leave the level in progress (its board kept if it is a rooms level). */
  private dropLive(): void {
    this.saveBoard();
    this.live?.stop?.();
    this.live = null;
  }

  /** Keep the board of the rooms level in progress, or forget it once solved or emptied. */
  private saveBoard(live = this.live): void {
    if (!live?.stop) return;
    const save = live.session.save();
    if (live.session.won || (save.pieces.length === 0 && save.hints === 0)) this.boards.remove(live.id);
    else this.boards.set(live.id, save);
  }

  private game(id: string): Screen {
    const before = this.campaign();
    const ref = before.ref(id)!;
    const { world, level, index } = ref;
    const openBefore = before.openWorldIds();
    const galaxiesBefore = before.openGalaxyIds();
    const shadowBefore = before.shadowOpen(world);
    const winCard = (): WinCard => {
      // A shadow level is a side path: it leads back to its world.
      if (ref.shadow) return { text: t('shadowDone'), nextLabel: t('backTo', { world: loc(world.name) }), next: () => this.go({ name: 'world', id: world.id }) };
      const after = this.campaign();
      const opened = after.worlds.filter((w) => after.worldOpen(w) && !openBefore.has(w.id));
      const galaxies = after.galaxies.filter((g) => after.galaxyOpen(g) && !galaxiesBefore.has(g.id));
      const news = [
        ...galaxies.map((g) => t('galaxyOpened', { galaxy: loc(g.name) })),
        opened.length ? t('worldOpened', { world: opened.map((w) => loc(w.name)).join(', ') }) : '',
        after.shadowOpen(world) && !shadowBefore ? t('shadowOpened', { world: loc(world.name) }) : '',
      ].filter(Boolean);
      const next = after.next(world);
      const sameWorld = next?.world === world;
      const complete = after.solvedCount(world) === after.total(world);
      return {
        text: complete ? t('worldComplete') : t('solvedText'),
        news: news.length ? news.join(' ') : undefined,
        nextLabel: sameWorld ? t('next') : t('toMap'),
        next: () => this.go(sameWorld ? { name: 'game', id: next!.level.id } : { name: 'map' }),
      };
    };
    const screen = new GameScreen({
      level,
      session: this.sessionFor(level),
      kicker: `${loc(world.name)} · ${ref.shadow ? t('shadowLevel') : index + 1}`,
      moon: ref.shadow,
      progress: this.progress,
      winCard,
      onExit: () => this.go({ name: 'world', id: world.id }),
      onReplay: () => {
        this.dropLive();
        this.go({ name: 'game', id }, false);
      },
      onSettings: () => this.openSettings(),
    });
    return { el: screen.el, destroy: () => screen.destroy(), refresh: () => screen.applySettings() };
  }

  private daily(key: string): Screen {
    const level = generateDaily(key);
    const screen = new GameScreen({
      level,
      session: this.sessionFor(level),
      kicker: t('daily'),
      progress: this.progress,
      winCard: () => ({ text: t('dailyDone'), nextLabel: t('back'), next: () => this.go({ name: 'menu' }) }),
      onExit: () => this.go({ name: 'menu' }),
      onReplay: () => {
        this.dropLive();
        this.go({ name: 'daily', key }, false);
      },
      onSettings: () => this.openSettings(),
    });
    return { el: screen.el, destroy: () => screen.destroy(), refresh: () => screen.applySettings() };
  }

  /** A draft level from prototypes/, leading to the next draft; it opens nothing. */
  private prototype(id: string): Screen {
    const i = PROTOTYPES.findIndex((l) => l.id === id);
    const level = PROTOTYPES[i];
    const next = PROTOTYPES[i + 1];
    const screen = new GameScreen({
      level,
      session: this.sessionFor(level),
      kicker: t('prototype'),
      progress: this.progress,
      winCard: () => ({ text: t('solvedText'), nextLabel: next ? t('next') : t('back'), next: () => this.go(next ? { name: 'prototype', id: next.id } : { name: 'menu' }) }),
      onExit: () => this.go({ name: 'menu' }),
      onReplay: () => {
        this.dropLive();
        this.go({ name: 'prototype', id }, false);
      },
      onSettings: () => this.openSettings(),
    });
    return { el: screen.el, destroy: () => screen.destroy(), refresh: () => screen.applySettings() };
  }

  /* ---------- Settings ---------- */

  private openSettings(): void {
    const overlay = settingsOverlay({
      progress: this.progress,
      onClose: () => {
        overlay.remove();
        this.current?.refresh?.();
      },
      onLanguage: (lang) => {
        this.progress.updateSettings({ lang });
        overlay.remove();
        setLanguage(lang); // Rebuilds the current screen.
        this.openSettings();
      },
      onReset: () => {
        this.progress.resetLevels();
        this.dropLive();
        this.boards.clear();
        overlay.remove();
        this.go({ name: 'menu' });
      },
    });
    this.modalRoot.append(overlay);
    overlay.querySelector<HTMLElement>('button')?.focus();
  }
}
