import { sound } from '../audio/sound';
import { Campaign } from '../game/campaign';
import { Progress } from '../game/progress';
import { Session } from '../game/session';
import { BoardSaves } from '../game/boardSaves';
import { makeBackup, restoreBackup, type Kept } from '../game/backup';
import { buildLevel, offered, problemOf } from '../game/draft';
import { OwnLevels } from '../game/ownLevels';
import { statistics } from '../game/statistics';
import { isRoomsLevel } from '../level/rooms';
import { detectLanguage, isLanguage, language, loc, onLanguageChange, setLanguage, t } from '../i18n';
import { openPages } from '../notebook/pages';
import { dailyId, dailyKey, dayName, isPlayableDay, previousKey, WEEK, weekdayOf } from '../level/daily';
import type { LevelDef } from '../level/schema';
import { colourMarks } from '../render/colourMarks';
import { GALAXIES, LEVELS, WORLDS } from '../levels';
import { archiveScreen, monthOf } from './archiveScreen';
import { loadDaily, readyDaily } from './dailyLoader';
import { restoreOverlay } from './backupCard';
import { h, overlay } from './dom';
import { EditorScreen } from './edit/editorScreen';
import { ownLevelsScreen } from './edit/ownLevelsScreen';
import { GameScreen, type GameScreenOptions } from './gameScreen';
import { worldScreen } from './mapScreens';
import type { HeaderOptions } from './play/header';
import type { WinCard } from './play/winCard';
import { universeScreen, type UniverseScreen, type UniverseView } from './universeScreen';
import { hasNewPage, notebookScreen, pageCard, pageId, pagesBeside, type AnyPage, type NotebookTab } from './notebookScreen';
import { settingsOverlay } from './settings';
import { statisticsScreen } from './statisticsScreen';
import { waitingScreen } from './waitingScreen';

type Route =
  | { name: 'menu' }
  | { name: 'map'; galaxy?: string; focus?: string }
  | { name: 'galaxies' }
  | { name: 'notebook' }
  | { name: 'world'; id: string }
  | { name: 'game'; id: string }
  | { name: 'daily'; key: string }
  | { name: 'archive' }
  | { name: 'statistics' }
  | { name: 'own' }
  | { name: 'edit'; id: string }
  | { name: 'try'; id: string };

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
  private own = new OwnLevels();
  private route: Route = { name: 'menu' };
  /** The world last opened, so the star map can centre on it. */
  private lastWorld: string | undefined;
  /** The notebook's tab shown last, to come back to. */
  private notebookTab: NotebookTab = 'pieces';
  /** The month the archive of daily puzzles shows (YYYY-MM). */
  private archiveMonth = monthOf(dailyKey());
  private modalRoot = h('div', { class: 'modal-root' });

  constructor(private root: HTMLElement) {
    this.applySettings();
    root.append(this.modalRoot);
    // Hints and play time change without a board change: keep them when the page goes away.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.saveBoard();
    });
    onLanguageChange(() => this.go(this.route, false));
    window.addEventListener('popstate', () => this.go(this.routeFromHash(), false));
    this.go(this.routeFromHash(), false);
  }

  private applySettings(): void {
    const s = this.progress.data.settings;
    setLanguage(isLanguage(s.lang) ? s.lang : detectLanguage());
    sound.enabled = s.sound;
    sound.setVolumes(s.effectsVolume, s.notesVolume);
    colourMarks.on = s.colourMarks;
    document.documentElement.classList.toggle('reduce-motion', s.reducedMotion);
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
    if (hash === '#/own') return { name: 'own' };
    const own = hash.match(/^#\/own\/(edit|try)\/(.+)$/);
    if (own) return this.own.get(own[2]) ? { name: own[1] as 'edit' | 'try', id: own[2] } : { name: 'own' };
    if (hash === '#/statistics') return { name: 'statistics' };
    if (hash === '#/daily') return { name: 'daily', key: dailyKey() };
    if (hash === '#/daily/archive') return { name: 'archive' };
    // Dev builds can open any day's puzzle, also those to come.
    const d = hash.match(/^#\/daily\/(\d{4}-\d{2}-\d{2})$/);
    if (d && (import.meta.env.DEV || isPlayableDay(d[1]))) return { name: 'daily', key: d[1] };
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
        return route.key === dailyKey() ? '#/daily' : `#/daily/${route.key}`;
      case 'archive':
        return '#/daily/archive';
      case 'own':
        return '#/own';
      case 'edit':
      case 'try':
        return `#/own/${route.name}/${route.id}`;
      case 'statistics':
        return '#/statistics';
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
              : route.name === 'archive'
                ? this.archive()
                : route.name === 'statistics'
                  ? this.statistics()
                  : route.name === 'own'
                    ? this.ownLevels()
                    : route.name === 'edit'
                      ? this.edit(route.id)
                      : route.name === 'try'
                        ? this.tryOwn(route.id)
                        : this.menu();
    this.current = screen;
    this.root.insertBefore(screen.el, this.modalRoot);
    const focusable = screen.el.querySelector<HTMLElement>('[autofocus]') ?? screen.el.querySelector<HTMLElement>('.btn.primary:not([hidden])');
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
        h('button', { class: 'btn', type: 'button', onclick: () => this.go({ name: 'own' }) }, t('ownLevels')),
        h(
          'div',
          { class: 'menu-pair' },
          h('button', { class: 'btn', type: 'button', onclick: () => this.go({ name: 'statistics' }) }, t('statistics')),
          h('button', { class: 'btn', type: 'button', onclick: () => this.openSettings() }, t('settings')),
        ),
      ),
    );
    return { el };
  }

  private dailyButton(): HTMLElement {
    const today = dailyKey();
    const solved = !!this.progress.level(dailyId(today));
    const streak = this.progress.streak(today, dailyId, previousKey);
    // Have it ready by the time it is opened.
    if (!solved) void loadDaily(today);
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
      this.openDay(today);
    });
    return b;
  }

  /** Play a day's puzzle; one that is solved starts afresh. */
  private openDay(key: string): void {
    if (this.live?.id === dailyId(key) && this.live.session.won) this.dropLive();
    this.go({ name: 'daily', key });
  }

  private archive(): Screen {
    const build = () =>
      archiveScreen({
        progress: this.progress,
        today: dailyKey(),
        month: this.archiveMonth,
        onMonth: (month) => {
          const forward = month > this.archiveMonth;
          this.archiveMonth = month;
          const fresh = build();
          screen.el.replaceWith(fresh);
          screen.el = fresh;
          // Keep the keyboard on the arrow that was used, or on the other one at the end of the road.
          const arrows = [...fresh.querySelectorAll<HTMLButtonElement>('.month-bar button')];
          (forward ? arrows.reverse() : arrows).find((b) => !b.disabled)?.focus();
        },
        onDay: (key) => {
          sound.unlock();
          sound.play('click');
          this.openDay(key);
        },
        onBack: () => this.openDay(dailyKey()),
        onSettings: () => this.openSettings(),
      });
    const screen: Screen = { el: build() };
    return screen;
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
        campaign: this.campaign().snapshot(),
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
        tab: this.notebookTab,
        onTab: (tab) => {
          this.notebookTab = tab;
          screen.refresh!();
          screen.el.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
        },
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
  private openPage(page: AnyPage): void {
    const campaign = this.campaign();
    const pages = pagesBeside(campaign, page);
    const i = pages.indexOf(page);
    this.progress.markPageSeen(pageId(page));
    const close = () => {
      dialog.remove();
      this.current?.refresh?.();
    };
    const card = pageCard({
      campaign,
      page,
      previous: pages[i - 1],
      next: pages[i + 1],
      onClose: close,
      onTurn: (to) => {
        dialog.remove();
        this.openPage(to);
      },
    });
    const dialog = overlay(card, close);
    this.modalRoot.append(dialog);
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
    return this.play({
      level,
      kicker: `${loc(world.name)} · ${ref.shadow ? t('shadowLevel') : index + 1}`,
      moon: ref.shadow,
      winCard,
      onExit: () => this.go({ name: 'world', id: world.id }),
      replay: { name: 'game', id },
    });
  }

  private daily(key: string): Screen {
    const past = key !== dailyKey();
    const leave = () => this.go({ name: past ? 'archive' : 'menu' });
    if (past) this.archiveMonth = monthOf(key);
    const header = {
      kicker: t('daily'),
      // From a past day, back leads to the calendar anyway.
      link: past ? undefined : { label: t('dailyArchive'), open: () => this.go({ name: 'archive' }) },
      onExit: leave,
    };
    const puzzle = readyDaily(key);
    if (!puzzle) return this.waitForDaily(key, header);
    // The day's tip explains its piece: show it at once to players who haven't met that piece yet.
    const campaign = this.campaign();
    const met = new Set<string>(openPages(WORLDS, (w) => campaign.worldOpen(w)).map((p) => p.piece));
    const level = { ...puzzle, introOnStart: (puzzle.solution ?? []).some((s) => s.type && !met.has(s.type)) };
    return this.play({
      ...header,
      level,
      winCard: () => ({ text: t(past ? 'dailyPastDone' : 'dailyDone'), nextLabel: t(past ? 'dailyArchive' : 'back'), next: leave }),
      // A puzzle begun on its day still counts for that day when it is solved after midnight.
      onFirstSolve: (session) => {
        if (dailyKey(new Date(session.stats.startedAt)) !== key) this.progress.markLate(key);
      },
      replay: { name: 'daily', key },
    });
  }

  /** While a day's puzzle is being made (a moment, mostly too short to see): its board, still empty. */
  private waitForDaily(key: string, header: Omit<HeaderOptions, 'onSettings'>): Screen {
    const screen: Screen = waitingScreen({
      ...header,
      name: dayName(key, language()),
      grid: WEEK[weekdayOf(key)],
      quality: this.progress.data.settings.quality,
      message: t('dailyLoading'),
      onSettings: () => this.openSettings(),
    });
    const since = performance.now();
    void loadDaily(key).then(() => {
      if (this.current !== screen) return;
      this.go(this.route, false);
      // The puzzle takes the empty board's place: it goes on with the fade-in instead of starting it again.
      this.current.el.style.animationDelay = `${since - performance.now()}ms`;
    });
    return screen;
  }

  private statistics(): Screen {
    const campaign = this.campaign();
    const el = statisticsScreen({
      campaign,
      stats: statistics(this.progress, campaign, { today: dailyKey(), idOf: dailyId, previous: previousKey }),
      onBack: () => this.go({ name: 'menu' }),
      onSettings: () => this.openSettings(),
    });
    return { el };
  }

  /* ---------- Own levels ---------- */

  private ownLevels(): Screen {
    const build = () =>
      ownLevelsScreen({
        drafts: this.own.all(),
        onNew: () => {
          const names = new Set(this.own.all().map((d) => d.name));
          let n = 1;
          while (names.has(t('ownDefaultName', { n }))) n++;
          this.go({ name: 'edit', id: this.own.create(t('ownDefaultName', { n })).id });
        },
        onEdit: (id) => {
          // Someone else's level becomes the player's own once they look inside.
          const { received: _, ...draft } = this.own.get(id)!;
          this.own.save(draft);
          this.go({ name: 'edit', id });
        },
        onTry: (id) => this.startTry(id),
        onEnter: (code) => {
          const draft = this.own.receive(code);
          if (typeof draft === 'string') return draft;
          this.startTry(draft.id);
          return null;
        },
        onDelete: (id) => {
          this.own.remove(id);
          const fresh = build();
          screen.el.replaceWith(fresh);
          screen.el = fresh;
          fresh.querySelector<HTMLElement>('.own-new')?.focus();
        },
        onBack: () => this.go({ name: 'menu' }),
        onSettings: () => this.openSettings(),
      });
    const screen: Screen = { el: build() };
    return screen;
  }

  private edit(id: string): Screen {
    const campaign = this.campaign();
    const met = new Set(openPages(WORLDS, (w) => campaign.worldOpen(w)).map((p) => p.piece));
    // Lights and borders that belong to a galaxy come with it.
    const galaxyOpen = (g: string) => campaign.galaxyOpen(campaign.galaxy(g)!);
    const screen = new EditorScreen({
      draft: this.own.get(id)!,
      palette: offered(met, galaxyOpen('glow')),
      edges: [...(galaxyOpen('echo') ? (['mirror'] as const) : []), ...(galaxyOpen('loop') ? (['wrap'] as const) : [])],
      settings: () => this.progress.data.settings,
      onSave: (draft) => this.own.save(draft),
      onRebuild: () => this.go({ name: 'edit', id }, false),
      onTry: () => this.startTry(id),
      onExit: () => this.go({ name: 'own' }),
    });
    return { el: screen.el, destroy: () => screen.destroy() };
  }

  /** Try an own level from its start, as it is now. */
  private startTry(id: string): void {
    if (this.live?.id === id) this.dropLive();
    this.go({ name: 'try', id });
  }

  private tryOwn(id: string): Screen {
    const draft = this.own.get(id)!;
    const level = buildLevel(draft);
    // An address can lead to a level that is not finished: that one can only be built.
    if (problemOf(level)) {
      this.route = { name: 'edit', id };
      history.replaceState(null, '', this.hashFor(this.route));
      return this.edit(id);
    }
    // Changed since it was last tried (the browser's Forward button can lead here): start afresh.
    if (this.live?.id === id && JSON.stringify(this.live.session.level) !== JSON.stringify(level)) this.dropLive();
    if (draft.received) {
      const list = () => this.go({ name: 'own' });
      return this.play({ level, kicker: t('receivedLevel'), practice: true, winCard: () => ({ text: t('receivedSolved'), nextLabel: t('ownLevels'), next: list }), onExit: list, replay: { name: 'try', id } });
    }
    const back = () => this.go({ name: 'edit', id });
    return this.play({ level, kicker: t('ownLevel'), practice: true, winCard: () => ({ text: t('ownSolved'), nextLabel: t('backToEditor'), next: back }), onExit: back, replay: { name: 'try', id } });
  }

  /** The game screen for a level; `replay` is the route that starts it afresh. */
  private play({ replay, ...opts }: Pick<GameScreenOptions, 'level' | 'kicker' | 'winCard' | 'onExit'> & Partial<Pick<GameScreenOptions, 'link' | 'moon' | 'onFirstSolve' | 'practice'>> & { replay: Route }): Screen {
    const screen = new GameScreen({
      ...opts,
      session: this.sessionFor(opts.level),
      progress: this.progress,
      onReplay: () => {
        this.dropLive();
        this.go(replay, false);
      },
      onSettings: () => this.openSettings(),
    });
    return { el: screen.el, destroy: () => screen.destroy(), refresh: () => screen.applySettings() };
  }

  /* ---------- Settings ---------- */

  private kept(): Kept {
    return { progress: this.progress, own: this.own, boards: this.boards };
  }

  private openRestore(): void {
    const dialog = restoreOverlay({
      onRestore: (backup) => {
        this.dropLive();
        restoreBackup(this.kept(), backup, dailyId);
        // Whatever screen was open may show what has just changed.
        this.go({ name: 'menu' });
        this.applySettings();
      },
      onClose: () => {
        dialog.remove();
        this.current?.refresh?.();
      },
    });
    this.modalRoot.append(dialog);
    dialog.querySelector<HTMLElement>('.card-actions button')?.focus();
  }

  private openSettings(): void {
    const dialog = settingsOverlay({
      progress: this.progress,
      onClose: () => {
        dialog.remove();
        this.current?.refresh?.();
      },
      onLanguage: (lang) => {
        this.progress.updateSettings({ lang });
        dialog.remove();
        setLanguage(lang); // Rebuilds the current screen.
        this.openSettings();
      },
      onReset: () => {
        this.progress.resetLevels();
        this.dropLive();
        this.boards.clear();
        dialog.remove();
        this.go({ name: 'menu' });
      },
      backup: () => {
        this.saveBoard();
        return JSON.stringify(makeBackup(this.kept(), WORLDS, LEVELS), null, 1);
      },
      onRestore: () => {
        dialog.remove();
        this.openRestore();
      },
    });
    this.modalRoot.append(dialog);
    dialog.querySelector<HTMLElement>('button')?.focus();
  }
}
