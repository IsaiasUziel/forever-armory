import { Download, MonitorSmartphone } from 'lucide-react';
import { useI18n } from '../i18n';
import { install, useInstallWay, type InstallWay } from '../lib/install';

export function InstallCard({ way }: { way: InstallWay }) {
  const { t } = useI18n();
  return (
    <section className="panel install-card" aria-labelledby="install-title">
      <MonitorSmartphone size={26} aria-hidden="true" />
      <div>
        <h2 id="install-title">{t.install.title}</h2>
        <p>{t.install.text}</p>
        {way !== 'prompt' && (
          <>
            <p className="install-steps">{t.install.steps[way]}</p>
            <p className="muted">{t.install.separate}</p>
          </>
        )}
      </div>
      {way === 'prompt' && (
        <button className="button quiet" onClick={() => void install()}>
          <Download size={16} aria-hidden="true" />
          {t.install.action}
        </button>
      )}
    </section>
  );
}

export function InstallApp() {
  const way = useInstallWay();
  return way && <InstallCard way={way} />;
}
