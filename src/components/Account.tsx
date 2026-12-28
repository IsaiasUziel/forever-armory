import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { LoaderCircle, User, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { isSignedInHere } from '../lib/account-session';

const AccountPanel = lazy(() => import('./AccountPanel'));

const returnedFromSignIn = () =>
  typeof window !== 'undefined' && /[?&]convexAuth(Code|Error)=/.test(window.location.search);

export function Account({
  notices,
  onPulled,
}: {
  notices: HTMLElement | null;
  onPulled: () => void;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const [returned] = useState(returnedFromSignIn);
  const [active, setActive] = useState(() => returned || isSignedInHere());
  const [signedIn, setSignedIn] = useState(isSignedInHere);

  useEffect(() => {
    if (returned && !dialog.current?.open) dialog.current?.showModal();
  }, [returned]);

  if (!import.meta.env.VITE_CONVEX_URL) return null;
  const label = signedIn ? t.account.title : t.account.signIn;
  return (
    <>
      <button
        type="button"
        className={`account-button${signedIn ? ' is-signed-in' : ''}`}
        aria-haspopup="dialog"
        aria-label={label}
        title={label}
        onClick={() => {
          setActive(true);
          dialog.current?.showModal();
        }}
      >
        <User size={18} aria-hidden="true" />
        <span aria-hidden="true">{label}</span>
      </button>
      <dialog
        ref={dialog}
        className="item-dialog account-dialog"
        aria-labelledby="account-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <button
          type="button"
          className="icon-button dialog-close"
          aria-label={t.account.close}
          onClick={() => dialog.current?.close()}
        >
          <X size={18} />
        </button>
        <h2 id="account-title">{t.account.title}</h2>
        {active && (
          <Suspense
            fallback={
              <p className="muted" role="status">
                <LoaderCircle className="spin" size={16} /> {t.account.loading}
              </p>
            }
          >
            <AccountPanel notices={notices} onPulled={onPulled} onSignedIn={setSignedIn} />
          </Suspense>
        )}
      </dialog>
    </>
  );
}
