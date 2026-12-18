import React from 'react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'Terjadi kesalahan pada tampilan aplikasi.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="vista-desktop min-h-screen flex items-center justify-center p-6">
          <div className="vista-window max-w-lg w-full rounded-xl overflow-hidden">
            <div className="vista-titlebar px-4 py-2.5 flex items-center justify-between">
              <span className="font-display font-semibold text-sm text-slate-900">
                Pemberitahuan Sistem — KapurAero
              </span>
            </div>
            <div className="p-6 bg-white/95 space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Terjadi Gangguan Sementara
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed break-words">
                {this.state.errorMessage}
              </p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="vista-btn-primary px-4 py-2 rounded-md text-sm font-medium cursor-pointer"
              >
                Muat Ulang Aplikasi
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
