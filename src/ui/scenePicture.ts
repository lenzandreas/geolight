/** Small still boards, drawn by the game's own engine: the notebook's scenes and pictures of own levels. */
import { evaluate } from '../core/rules';
import { trace } from '../core/tracer';
import { inPhase, PHASES, type Entity, type Phase } from '../core/types';
import { t } from '../i18n';
import type { SceneDef } from '../notebook/pages';
import { Renderer } from '../render/renderer';
import { DAY, NIGHT } from '../render/theme';
import { h, icon } from './dom';

/** A still picture of a scene, or of its day and its night: traced once, drawn once, then left alone. */
export function scenePicture(scene: SceneDef, cssW: number, label: string): HTMLElement {
  const entities: Entity[] = scene.entities.map((e, i) => ({ id: `e${i}`, type: e.type, x: e.x, y: e.y, angle: e.angle ?? 0, params: e.params ?? {}, ...(e.phase ? { phase: e.phase } : {}) }));
  const light = trace(entities, { width: scene.w, height: scene.h, edges: scene.edges, dayNight: scene.dayNight });
  const result = evaluate(entities, light);
  const draw = (phase?: Phase): HTMLCanvasElement => {
    const canvas = h('canvas', { class: 'page-scene', role: 'img', 'aria-label': phase ? `${label}: ${t(phase)}` : label });
    const renderer = new Renderer(canvas, phase === 'day' ? DAY : NIGHT);
    renderer.resize(cssW, Math.round((cssW * scene.h) / scene.w), scene.w, scene.h, scene.edges);
    // A scroll bar in the card leaves less room than `cssW`: the picture then shrinks with it.
    Object.assign(canvas.style, { maxWidth: '100%', height: 'auto' });
    const other = phase === 'day' ? 'night' : 'day';
    renderer.draw({
      gridW: scene.w,
      gridH: scene.h,
      pieces: phase ? inPhase(entities, phase) : entities,
      ...(phase ? { other: { phase: other, entities: entities.filter((e) => e.phase === other), trace: null } } : {}),
      trace: (phase && light.phases?.[phase]) || light,
      swings: scene.entities.some((e) => e.type === 'polCube'),
      statuses: new Map(((phase && result.phases?.[phase]) || result.targets).map((s) => [s.id, s])),
      lockOf: () => 'fixed',
      selectedId: null,
      hoverId: null,
      floating: null,
      hint: null,
      dropCell: null,
      time: 0,
      wonFor: -1,
    });
    return canvas;
  };
  if (!scene.dayNight) return draw();
  return h('div', { class: 'page-scenes' }, ...PHASES.map((phase) => h('figure', {}, draw(phase), h('figcaption', {}, icon(phase === 'day' ? 'sun' : 'moon'), t(phase)))));
}
