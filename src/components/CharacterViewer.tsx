import { useEffect, useRef, useState } from 'react';
import {
  Box,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  Pause,
  Play,
  RotateCcw,
  Shield,
  X,
} from 'lucide-react';
import type { Character } from '../../shared/types';

export function CharacterViewer({ character }: { character: Character }) {
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>(
    'idle',
  );
  const [attempt, setAttempt] = useState(0);
  const [paused, setPaused] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [imageFailed, setImageFailed] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const send = (type: string, data: Record<string, unknown> = {}) =>
    frame.current?.contentWindow?.postMessage(
      { channel: 'forever-viewer', type, ...data },
      window.location.origin,
    );
  useEffect(() => {
    if (state !== 'loading') return;
    const timeout = window.setTimeout(() => setState('error'), 35000);
    const receive = (event: MessageEvent) => {
      if (
        event.source !== frame.current?.contentWindow ||
        event.origin !== window.location.origin ||
        event.data?.channel !== 'forever-viewer'
      )
        return;
      if (event.data.type === 'mounted') send('init', { character, paused });
      if (event.data.type === 'ready') setState('ready');
      if (event.data.type === 'error') setState('error');
    };
    window.addEventListener('message', receive);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener('message', receive);
    };
  }, [state, attempt, character, paused]);
  const active = state === 'loading' || state === 'ready';
  const showRender = !active && Boolean(character.media.render) && !imageFailed;
  const missingModels = character.equipment
    .filter((item) => item.modelMissing)
    .map((item) => item.name);
  const missingLabel =
    missingModels.length > 2
      ? `${missingModels.slice(0, 2).join(', ')} +${missingModels.length - 2}`
      : missingModels.join(', ');
  return (
    <section
      className={`character-viewer${showRender ? ' has-render' : ''}`}
      aria-label="Character appearance"
    >
      <div className="viewer-grid" aria-hidden="true" />
      <div className="viewer-halo" aria-hidden="true" />
      <span className="viewer-kicker">
        {state === 'ready' ? 'EXPERIMENTAL 3D' : 'CHARACTER APPEARANCE'}
      </span>
      {active && (
        <iframe
          key={attempt}
          ref={frame}
          src="/viewer.html"
          title="Experimental interactive character model"
          className={`model-frame ${state === 'ready' ? 'is-ready' : ''}`}
        />
      )}
      {!active && showRender ? (
        <div className="official-render-frame">
          <img
            className="official-render"
            src={character.media.render}
            alt={`Official static render of ${character.name}`}
            onError={() => setImageFailed(true)}
          />
        </div>
      ) : (
        !active && (
          <div className="class-emblem" aria-hidden="true">
            <Shield strokeWidth={0.65} />
            <span>II</span>
          </div>
        )
      )}
      {state !== 'ready' && (
        <div className="viewer-prompt">
          <p className="viewer-title">
            {state === 'loading'
              ? 'Summoning your character'
              : state === 'error'
                ? 'The model could not load'
                : showRender
                  ? 'Official character render'
                  : 'A hero, in the making.'}
          </p>
          <p>
            {state === 'loading'
              ? 'Loading model and equipment from the external viewer.'
              : state === 'error'
                ? 'The external viewer is unavailable. Your gear and guide are still here.'
                : 'Explore a full-body model with experimental WoW assets.'}
          </p>
          {state !== 'loading' && (
            <button
              className="button viewer-button"
              onClick={() => {
                setAttempt((a) => a + 1);
                setState('loading');
              }}
            >
              <Box size={16} />
              {state === 'error' ? 'Retry 3D model' : 'Load 3D model'}
            </button>
          )}
          {state === 'loading' && (
            <>
              <LoaderCircle className="spin" size={22} />
              <button className="text-button" onClick={() => setState('idle')}>
                Cancel
              </button>
            </>
          )}
        </div>
      )}
      {state === 'ready' && (
        <div className="viewer-controls">
          <button
            aria-label="Rotate left"
            onClick={() => send('rotate', { delta: -0.35 })}
          >
            <ChevronLeft size={17} />
          </button>
          <button
            aria-label={paused ? 'Play animation' : 'Pause animation'}
            onClick={() => {
              send('pause', { paused: !paused });
              setPaused(!paused);
            }}
          >
            {paused ? <Play size={15} /> : <Pause size={15} />}
          </button>
          <button aria-label="Reset view" onClick={() => send('reset')}>
            <RotateCcw size={15} />
          </button>
          <button
            aria-label="Rotate right"
            onClick={() => send('rotate', { delta: 0.35 })}
          >
            <ChevronRight size={17} />
          </button>
          <button aria-label="Close 3D model" onClick={() => setState('idle')}>
            <X size={15} />
          </button>
        </div>
      )}
      <p className="viewer-disclaimer">
        {state === 'ready' ? 'Drag to rotate · ' : ''}
        {state === 'ready' && missingLabel
          ? `Not in 3D: ${missingLabel}. `
          : ''}
        Experimental approximation. Some Forever-only item models may be
        missing.
      </p>
    </section>
  );
}
