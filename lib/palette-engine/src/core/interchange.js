/** interchange.js — la línea de tiempo para FilmCraft u otro editor: OpenTimelineIO y subtítulos SRT. */
import { segments } from './prompt.js';
import { blockStart } from './director.js';

const rt = (seconds, fps) => ({ OTIO_SCHEMA: 'RationalTime.1', rate: fps, value: Math.round(seconds * fps) });
const range = (start, dur, fps) => ({ OTIO_SCHEMA: 'TimeRange.1', start_time: rt(start, fps), duration: rt(dur, fps) });

/** `files[i]` = ruta del vídeo del tramo i (generado, o el ensayo 3D mientras no exista). */
export function toOTIO(project, files = []) {
  const fps = project.global.fps;
  const clips = segments(project).map((s) => ({
    OTIO_SCHEMA: 'Clip.1', name: `Tramo ${s.index + 1}`, source_range: range(0, s.duration, fps),
    media_reference: { OTIO_SCHEMA: 'ExternalReference.1', target_url: files[s.index] ?? `tramo_${s.index + 1}.mp4`, available_range: range(0, s.duration, fps) },
    markers: s.blocks.map((i) => ({
      OTIO_SCHEMA: 'Marker.2', name: project.blocks[i].text.slice(0, 80), color: 'GREEN',
      marked_range: range(blockStart(project, i) - s.start, project.blocks[i].duration, fps),
    })),
  }));
  return {
    OTIO_SCHEMA: 'Timeline.1', name: project.global.title,
    tracks: { OTIO_SCHEMA: 'Stack.1', name: 'tracks', children: [{ OTIO_SCHEMA: 'Track.1', name: 'V1', kind: 'Video', children: clips }] },
  };
}

const stamp = (s) => {
  const ms = Math.round(s * 1000), p = (v, n = 2) => String(v).padStart(n, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};

export function toSRT(project) {
  let n = 0;
  return project.blocks.map((b, i) => {
    if (!b.dialogue || b.dialogue.cont) return '';
    const a = blockStart(project, i);
    const length = project.blocks.slice(i + 1).findIndex((x) => !x.dialogue?.cont);
    const until = project.blocks.slice(i, i + 1 + (length < 0 ? project.blocks.length : length)).reduce((s, x) => s + x.duration, a);
    return `${++n}\n${stamp(a + 0.2)} --> ${stamp(until - 0.1)}\n${b.dialogue.line}\n`;
  }).filter(Boolean).join('\n');
}
