import React from 'react';

// Si una pantalla falla (p. ej. por un dato guardado con formato viejo), se muestra un aviso
// con salida en lugar de dejar la app en blanco. Los datos guardados no se tocan.
export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Error en la pantalla:', error, info?.componentStack);
  }

  componentDidUpdate(prevProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="card max-w-lg mx-auto my-10 p-6 text-center space-y-3">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">Algo no salió bien en esta pantalla</h2>
        <p className="text-[14px] text-slate-600 dark:text-slate-300">
          Tus datos siguen guardados. Probá volver al inicio o recargar la página. Si se repite, escribinos.
        </p>
        <div className="flex justify-center gap-2 pt-1">
          {this.props.onReset && (
            <button type="button" className="btn btn-secondary text-xs" onClick={() => { this.setState({ error: null }); this.props.onReset(); }}>
              Volver al inicio
            </button>
          )}
          <button type="button" className="btn btn-primary text-xs" onClick={() => window.location.reload()}>
            Recargar
          </button>
        </div>
      </div>
    );
  }
}
