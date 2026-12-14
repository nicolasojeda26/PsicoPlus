import React, { useState, useCallback, useEffect, useRef } from 'react';
import { AlertTriangle, HelpCircle, X } from 'lucide-react';
import { ConfirmContext } from './useConfirm';

export const ConfirmProvider = ({ children }) => {
  const [dialog, setDialog] = useState(null);
  const [inputValue, setInputValue] = useState('');
  const resolverRef = useRef(null);

  const closeWith = useCallback((result) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setDialog(null);
    setInputValue('');
    if (resolve) resolve(result);
  }, []);

  const confirmAction = useCallback((options) => {
    const opts = typeof options === 'string' ? { message: options } : (options || {});
    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setInputValue(opts.defaultValue || '');
      setDialog({
        mode: opts.mode || 'confirm', // 'confirm' | 'prompt'
        title: opts.title || 'Confirmar acción',
        message: opts.message || '',
        confirmText: opts.confirmText || 'Confirmar',
        cancelText: opts.cancelText || 'Cancelar',
        danger: Boolean(opts.danger),
        placeholder: opts.placeholder || '',
      });
    });
  }, []);

  const promptAction = useCallback((options) => {
    const opts = typeof options === 'string' ? { message: options } : (options || {});
    return confirmAction({ ...opts, mode: 'prompt' });
  }, [confirmAction]);

  useEffect(() => {
    if (!dialog) return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        closeWith(dialog.mode === 'prompt' ? null : false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog, closeWith]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!dialog) return;
    closeWith(dialog.mode === 'prompt' ? inputValue : true);
  };

  return (
    <ConfirmContext.Provider value={{ confirm: confirmAction, prompt: promptAction }}>
      {children}
      {dialog && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
          onClick={() => closeWith(dialog.mode === 'prompt' ? null : false)}
        >
          <div
            className="card max-w-md w-full p-5 sm:p-6 shadow-[var(--shadow-pop)] space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                    dialog.danger
                      ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300'
                      : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  }`}
                >
                  {dialog.danger ? <AlertTriangle size={19} /> : <HelpCircle size={19} />}
                </div>
                <div className="min-w-0">
                  <h3 id="confirm-dialog-title" className="text-[15px] font-semibold text-slate-900 dark:text-white">
                    {dialog.title}
                  </h3>
                  {dialog.message && (
                    <p className="text-[13px] text-slate-600 dark:text-slate-300 mt-1 whitespace-pre-line leading-relaxed">
                      {dialog.message}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => closeWith(dialog.mode === 'prompt' ? null : false)}
                aria-label="Cerrar diálogo"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {dialog.mode === 'prompt' && (
                <input
                  type="text"
                  autoFocus
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  placeholder={dialog.placeholder}
                  className="input-field font-mono text-xs"
                />
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => closeWith(dialog.mode === 'prompt' ? null : false)}
                  className="btn btn-secondary text-xs"
                >
                  {dialog.cancelText}
                </button>
                <button
                  type="submit"
                  autoFocus={dialog.mode !== 'prompt'}
                  className={`btn text-xs ${dialog.danger ? 'btn-danger' : 'btn-primary'}`}
                >
                  {dialog.confirmText}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
};
