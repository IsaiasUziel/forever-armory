import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  Box,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  Pause,
  Play,
  RotateCcw,
  ScanFace,
  Shield,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { Character } from '../../shared/types';
import { hasViewerModel } from '../../shared/model-viewer';
import { useI18n } from '../i18n';
import { useRenderBounds } from '../lib/render-bounds';

export function CharacterViewer({ character }: { character: Character }) {
  const { t } = useI18n();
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
  const bounds = useRenderBounds(character.media.render);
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
      aria-label={t.viewer.label}
    >
      <div className="viewer-halo" aria-hidden="true" />
      {active && (
        <iframe
          key={attempt}
          ref={frame}
          src="/viewer.html"
          title={t.viewer.frame}
          className={`model-frame ${state === 'ready' ? 'is-ready' : ''}`}
        />
      )}
      {!active &&
        (showRender ? (
          <div className="official-render-frame">
            <img
              className="official-render"
              style={
                bounds
                  ? ({
                      '--render-top': bounds.top,
                      '--render-bottom': bounds.bottom,
                    } as CSSProperties)
                  : undefined
              }
              src={character.media.render}
              alt={t.viewer.alt(character.name)}
              onError={() => setImageFailed(true)}
            />
          </div>
        ) : (
          <div className="class-emblem" aria-hidden="true">
            <Shield strokeWidth={0.65} />
          </div>
        ))}
      <div className="viewer-footer">
        {state === 'ready' ? (
          <>
            <div className="viewer-controls">
              <button
                className="icon-button"
                aria-label={t.viewer.left}
                onClick={() => send('rotate', { delta: -0.35 })}
              >
                <ChevronLeft size={18} />
              </button>
              <button
                className="icon-button"
                aria-label={paused ? t.viewer.play : t.viewer.pause}
                onClick={() => {
                  send('pause', { paused: !paused });
                  setPaused(!paused);
                }}
              >
                {paused ? <Play size={16} /> : <Pause size={16} />}
              </button>
              <button
                className="icon-button"
                aria-label={t.viewer.reset}
                onClick={() => send('reset')}
              >
                <RotateCcw size={16} />
              </button>
              <button
                className="icon-button"
                aria-label={t.viewer.right}
                onClick={() => send('rotate', { delta: 0.35 })}
              >
                <ChevronRight size={18} />
              </button>
              <span className="control-divider" aria-hidden="true" />
              <button
                className="icon-button"
                aria-label={t.viewer.zoomOut}
                onClick={() => send('zoom', { steps: -3 })}
              >
                <ZoomOut size={17} />
              </button>
              <button
                className="icon-button"
                aria-label={t.viewer.zoomIn}
                onClick={() => send('zoom', { steps: 3 })}
              >
                <ZoomIn size={17} />
              </button>
              <button
                className="icon-button"
                aria-label={t.viewer.face}
                title={t.viewer.face}
                onClick={() => send('face')}
              >
                <ScanFace size={17} />
              </button>
              <span className="control-divider" aria-hidden="true" />
              <button
                className="icon-button"
                aria-label={t.viewer.close}
                onClick={() => setState('idle')}
              >
                <X size={16} />
              </button>
            </div>
            <p>
              {t.viewer.drag}
              {missingLabel && ` ${t.viewer.missing(missingLabel)}`}
            </p>
          </>
        ) : state === 'loading' ? (
          <>
            <p role="status">
              <LoaderCircle className="spin" size={18} /> {t.viewer.loading}
            </p>
            <button className="button quiet" onClick={() => setState('idle')}>
              {t.viewer.cancel}
            </button>
          </>
        ) : (
          <>
            {state === 'error' && <p role="status">{t.viewer.failed}</p>}
            {!showRender && state !== 'error' && <p>{t.viewer.noRender}</p>}
            {hasViewerModel(character.raceId) && (
              <button
                className="button quiet"
                onClick={() => {
                  setAttempt((value) => value + 1);
                  setState('loading');
                }}
              >
                <Box size={16} />
                {state === 'error' ? t.viewer.retry : t.viewer.load}
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
