import { useEffect, useRef } from 'react';
import { Shield, X } from 'lucide-react';
import type { EquipmentItem } from '../../shared/types';
import { useI18n } from '../i18n';
import { ItemTooltipBody } from './ItemTooltip';

export function ItemDialog({
  item,
  onClose,
}: {
  item: EquipmentItem | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (item) dialog.current?.showModal();
  }, [item]);
  return (
    <dialog
      ref={dialog}
      className="item-dialog"
      aria-label={item?.name}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) dialog.current?.close();
      }}
    >
      {item && (
        <>
          <button
            className="icon-button dialog-close"
            aria-label={t.character.close}
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
          <div className="dialog-item-head">
            {item.icon ? (
              <img
                className="dialog-icon"
                src={item.icon}
                alt=""
                onError={(event) => {
                  event.currentTarget.style.display = 'none';
                }}
              />
            ) : (
              <span className="dialog-icon">
                <Shield size={22} />
              </span>
            )}
            <div>
              <span className="dialog-slot">
                {t.slots[item.slot] ?? item.slotName} ·{' '}
                {t.quality[item.quality] ?? item.quality.toLowerCase()}
              </span>
              <h2 className={`quality-text-${item.quality.toLowerCase()}`}>
                {item.name}
              </h2>
            </div>
          </div>
          <ItemTooltipBody item={item} heading={false} />
        </>
      )}
    </dialog>
  );
}
