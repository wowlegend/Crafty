import React, { type ErrorInfo, type ReactNode } from 'react';
import { t } from '../i18n/i18n.ts';

// M6 #8: the last-resort crash screen. Lifted out of index.jsx 2026-08-12 so it can be RENDERED by a
// test rather than grepped. It used to live inside the bootstrap module, next to
// `ReactDOM.createRoot(document.getElementById('root'))` and the `window.useGameStore` assignment — so
// importing it meant booting the whole app, and the only reachable gate was a regex over index.jsx
// asserting that two literal hex strings and the substring `window.location.reload` appeared somewhere
// in the file. That gate could not tell whether the fallback renders, whether the button is wired, or
// whether the component stack is actually withheld from players. It went red on a palette refactor and
// stayed green through anything that mattered.
//
// The styles are deliberately SELF-CONTAINED inline hex rather than theme tokens or Tailwind classes:
// this thing has to paint during a crash that may have happened before `applyThemeVars` ran or the CSS
// loaded. A crash screen that depends on the system that crashed is not a crash screen.
interface Crash { hasError: boolean; error: Error | null; errorInfo: ErrorInfo | null }

export class ErrorBoundary extends React.Component<{ children?: ReactNode; onCrash?: (error: Error) => void }, Crash> {
  constructor(props: { children?: ReactNode; onCrash?: (error: Error) => void }) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  override componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught an error', error, errorInfo);
    this.setState({ errorInfo });
    this.props.onCrash?.(error);
    // Asked for late: this screen has to stand before the game's own code does.
    import('../render/thisRun.ts').then(({ diary }) => { diary.trouble(String(error)); diary.keep(true); }).catch(() => {});
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div data-testid="error-boundary" style={{ boxSizing: 'border-box', minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '20px', background: 'radial-gradient(90% 60% at 50% 110%, #5A2410, #0D181F 70%)', fontFamily: "'Alegreya Sans', system-ui, sans-serif", userSelect: 'text' }}>
          <div style={{ boxSizing: 'border-box', width: '100%', maxWidth: '560px', minWidth: 0, background: '#13212A', border: '2px solid #3A5664', padding: '28px 26px', color: '#F6F0E2', fontSize: '17px', lineHeight: 1.4 }}>
            <svg viewBox="0 0 40 60" width="34" height="51" aria-hidden="true" style={{ display: 'block', marginBottom: '14px' }}>
              <path fill="#E8641F" d="M20 0 L25 13 L32 9 L33 24 L39 32 L36 48 L28 60 H12 L4 49 L1 33 L8 22 L9 10 L15 16Z" />
              <path fill="#FFA23A" d="M21 17 L25 28 L31 27 L31 43 L25 60 H15 L8 47 L10 33 L15 35Z" />
              <path fill="#FFEAB0" d="M20 34 L24 42 L26 49 L22 60 H17 L13 50Z" />
            </svg>
            <h1 style={{ margin: '0 0 8px', fontFamily: 'Grenze, Georgia, serif', fontSize: '31px', lineHeight: 1.15, fontWeight: 600 }}>{t('error.title')}</h1>
            <p style={{ margin: '0 0 20px' }}>{t('error.body')}</p>
            <button data-testid="error-reload" onClick={() => window.location.reload()} style={{ minHeight: '48px', background: 'linear-gradient(180deg, #FFC873, #F39A35 55%, #DE7A22)', color: '#2A1204', border: '2px solid #FFEBC4', padding: '10px 26px', fontFamily: 'Grenze, Georgia, serif', fontWeight: 600, fontSize: '20px', cursor: 'pointer' }}>{t('ui.reload')}</button>
            <p style={{ margin: '20px 0 0', color: '#A9BAC0', fontSize: '15px', overflowWrap: 'anywhere' }}>{this.state.error && this.state.error.toString()}</p>
            {import.meta.env.DEV && this.state.errorInfo && (
              <pre data-testid="error-stack" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: '13px', color: '#A9BAC0', margin: '14px 0 0', maxHeight: '30vh', overflow: 'auto' }}>
                {this.state.errorInfo.componentStack}
              </pre>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
