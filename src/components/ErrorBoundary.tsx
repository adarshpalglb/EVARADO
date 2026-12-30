import React from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let friendly = 'Something unexpected happened. Please reload to continue.';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed.error === 'string') {
        friendly = parsed.error.includes('permission') || parsed.error.includes('PERMISSION_DENIED')
          ? 'Cloud sync access was denied for this account. Please sign in again with a verified Google account.'
          : parsed.error;
      }
    } catch {
      if (error?.message) {
        friendly = error.message;
      }
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: Error) {
    console.error('EVARADO ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen min-h-[100dvh] w-full items-center justify-center bg-white px-6 text-[#1f1f1f] dark:bg-black dark:text-[#f4f4f5]">
          <div className="w-full max-w-md rounded-3xl bg-[#f0f4f9] p-7 text-center dark:bg-[#0f0f11]">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fce8e6] text-[#b3261e] dark:bg-[#3c2322] dark:text-[#f28b82]">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h1 className="font-display text-lg font-medium">Unable to load view</h1>
            <p className="mt-2 text-sm text-[#5f6368] dark:text-[#a1a1aa]">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="mt-5 inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#1a73e8] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1557b0] dark:bg-[#f4f4f5] dark:text-black"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Reload EVARADO</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
