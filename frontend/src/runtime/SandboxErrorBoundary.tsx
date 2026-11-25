import React from 'react';

interface ErrorBoundaryState {
  errorMessage: string | null;
}

export class SandboxErrorBoundary extends React.Component<
  { children: React.ReactNode; onReset?: () => void },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode; onReset?: () => void }) {
    super(props);
    this.state = { errorMessage: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { errorMessage: error.message || 'Gadget Sandbox failed to render.' };
  }

  render() {
    if (this.state.errorMessage) {
      return (
        <div
          role="alert"
          className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[#12141A] p-6 text-center text-zinc-200"
        >
          <p className="text-sm font-medium text-red-300">Sandboxed Gadget Isolated Fault</p>
          <p className="max-w-md font-mono text-xs text-zinc-400">{this.state.errorMessage}</p>
          <button
            type="button"
            onClick={() => {
              this.setState({ errorMessage: null });
              this.props.onReset?.();
            }}
            className="rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-white/10"
          >
            Reload Sandboxed Gadget
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
