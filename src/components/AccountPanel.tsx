import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ConvexAuthProvider, useAuthActions } from '@convex-dev/auth/react';
import {
  useOauth,
  useSignInWithDiscord,
  type OauthFlowError,
} from '@convex-dev/auth/methods/discord/react';
import { ConvexReactClient, useConvexAuth, useMutation, useQuery } from 'convex/react';
import { LoaderCircle } from 'lucide-react';
import { api } from '../../convex/_generated/api';
import { useI18n } from '../i18n';
import type { Messages } from '../locales/en';
import { AccountSync, type SyncState } from '../lib/account-sync';
import { rememberSignedIn } from '../lib/account-session';
import type { Save } from '../lib/saves';
import { onStorageWrite } from '../lib/storage';
import { PlanQuestions } from './PlanQuestions';

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL);

interface PanelProps {
  notices: HTMLElement | null;
  onPulled: () => void;
  onSignedIn: (signedIn: boolean) => void;
}

export default function AccountPanel(props: PanelProps) {
  return (
    <ConvexAuthProvider client={convex} api={api.auth}>
      <Session {...props} />
    </ConvexAuthProvider>
  );
}

function flowErrorText(t: Messages, { error }: OauthFlowError): string {
  if (error === 'ACCESS_DENIED') return t.account.cancelled;
  return error === 'EXPIRED' ? t.account.expired : t.account.signInFailed;
}

function Session({ notices, onPulled, onSignedIn }: PanelProps) {
  const { t } = useI18n();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const account = useQuery(api.saves.mine, isAuthenticated ? {} : 'skip');
  const signedIn = isAuthenticated && account !== null;

  useEffect(() => {
    if (isLoading) return;
    rememberSignedIn(signedIn);
    onSignedIn(signedIn);
  }, [isLoading, signedIn, onSignedIn]);

  if (isLoading || (isAuthenticated && account === undefined))
    return (
      <p className="muted" role="status">
        <LoaderCircle className="spin" size={16} /> {t.account.loading}
      </p>
    );
  if (!account) return <SignIn />;
  return (
    <SignedIn
      key={account.user.id}
      user={account.user}
      saves={account.saves}
      notices={notices}
      onPulled={onPulled}
    />
  );
}

function SignIn() {
  const { t } = useI18n();
  const { signIn } = useSignInWithDiscord(api.auth);
  const { flowError } = useOauth();
  const [state, setState] = useState<'idle' | 'opening' | 'failed'>('idle');
  const error =
    state === 'failed' ? t.account.signInFailed : flowError && flowErrorText(t, flowError);

  async function start() {
    setState('opening');
    const result = await signIn();
    if (result.status === 'error') setState('failed');
  }

  return (
    <>
      <p>{t.account.intro}</p>
      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
      <button
        type="button"
        className="button primary"
        disabled={state === 'opening'}
        onClick={() => void start()}
      >
        {state === 'opening' && <LoaderCircle className="spin" size={16} aria-hidden="true" />}
        {t.account.discord}
      </button>
      <p className="hint">{t.account.privacy}</p>
    </>
  );
}

const IDLE: SyncState = { saving: false, failed: false, questions: [] };

function useAccountSync(account: string, saves: Save[], onPulled: () => void) {
  const push = useMutation(api.saves.replace);
  const [state, setState] = useState(IDLE);
  const pulled = useRef(onPulled);
  pulled.current = onPulled;
  const [sync, setSync] = useState<AccountSync | null>(null);

  useEffect(() => {
    const started = new AccountSync(account, push, () => pulled.current(), setState);
    let queued = false;
    const stopListening = onStorageWrite(() => {
      if (queued) return;
      queued = true;
      queueMicrotask(() => {
        queued = false;
        started.run();
      });
    });
    setSync(started);
    return () => {
      stopListening();
      started.stop();
    };
  }, [account, push]);

  useEffect(() => sync?.receive(saves), [sync, saves]);

  return useMemo(
    () => ({ ...state, answer: (id: string, keep: 'local' | 'remote') => sync?.answer(id, keep) }),
    [state, sync],
  );
}

function SignedIn({
  user,
  saves,
  notices,
  onPulled,
}: {
  user: { id: string; name: string };
  saves: Save[];
  notices: HTMLElement | null;
  onPulled: () => void;
}) {
  const { t } = useI18n();
  const text = t.account;
  const { signOut } = useAuthActions();
  const deleteAccount = useMutation(api.users.deleteAccount);
  const { saving, failed, questions, answer } = useAccountSync(user.id, saves, onPulled);
  const [removal, setRemoval] = useState<'idle' | 'asking' | 'removing' | 'failed'>('idle');
  const count = (kind: Save['kind']) => saves.filter((save) => save.kind === kind).length;

  async function remove() {
    setRemoval('removing');
    try {
      await deleteAccount({});
      await signOut();
    } catch {
      setRemoval('failed');
    }
  }

  return (
    <>
      <p>{text.signedIn(user.name)}</p>
      <p>{text.stored(text.characters(count('character')), text.plans(count('talentPlan')))}</p>
      <p className="muted">{text.rest}</p>
      <p className="muted" role="status">
        {saving && text.saving}
      </p>
      {failed && (
        <p className="error-message" role="alert">
          {text.failed}
        </p>
      )}
      {removal === 'idle' ? (
        <>
          <div className="account-actions">
            <button type="button" className="button quiet" onClick={() => void signOut()}>
              {text.signOut}
            </button>
            <button type="button" className="text-button" onClick={() => setRemoval('asking')}>
              {text.remove}
            </button>
          </div>
          <p className="hint">{text.signOutHint}</p>
        </>
      ) : (
        <div className="notice" role="alert">
          <p>{removal === 'failed' ? text.removeFailed : text.removeWarning}</p>
          <div className="account-actions">
            <button
              type="button"
              className="button quiet"
              disabled={removal === 'removing'}
              onClick={() => void remove()}
            >
              {text.removeConfirm}
            </button>
            <button
              type="button"
              className="text-button"
              disabled={removal === 'removing'}
              onClick={() => setRemoval('idle')}
            >
              {text.keep}
            </button>
          </div>
        </div>
      )}
      {notices &&
        createPortal(<PlanQuestions questions={questions} onAnswer={answer} />, notices)}
    </>
  );
}
