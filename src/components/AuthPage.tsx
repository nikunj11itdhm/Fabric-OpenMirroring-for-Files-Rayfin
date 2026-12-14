import { ArrowRight, Database, FileSpreadsheet, ShieldCheck } from 'lucide-react';
import { useState } from 'react';

import { useAuth } from '@/hooks/AuthContext';

export function AuthPage() {
  const { signIn, fabricAuthEnabled } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSignIn = async () => {
    setError(null);
    setIsLoading(true);
    try {
      await signIn();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Failed to sign in.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="auth-shell">
      <section className="auth-story">
        <div className="brand-mark brand-mark-light" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <div>
          <p className="mb-4 text-xs font-semibold uppercase tracking-[0.2em] text-white/60">
            Fabric file bridge
          </p>
          <h1 className="font-heading max-w-2xl text-5xl font-semibold leading-[1.04] tracking-[-0.04em] text-white md:text-7xl">
            Files in. Mirrored tables out.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-white/70">
            A secure path from operational workbooks to governed, queryable data
            in Microsoft Fabric.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="auth-feature">
            <FileSpreadsheet size={18} />
            Excel + CSV
          </div>
          <div className="auth-feature">
            <Database size={18} />
            Open Mirroring
          </div>
          <div className="auth-feature">
            <ShieldCheck size={18} />
            Entra secured
          </div>
        </div>
      </section>

      <section className="flex items-center justify-center bg-background p-8">
        <div className="w-full max-w-md">
          <p className="eyebrow">OpenMirroring-fabric-app</p>
          <h2 className="font-heading mt-2 text-3xl font-semibold tracking-tight">
            Welcome to your data landing desk.
          </h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Sign in with the Fabric account that has access to the target
            workspace, Lakehouse, and mirrored database.
          </p>

          <button
            type="button"
            onClick={() => void handleSignIn()}
            disabled={isLoading}
            className="primary-button mt-8 w-full py-3"
          >
            {isLoading
              ? fabricAuthEnabled
                ? 'Opening Fabric...'
                : 'Signing in...'
              : 'Continue with Microsoft'}
            <ArrowRight size={18} />
          </button>

          {error && (
            <p className="mt-4 rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
              {error}
            </p>
          )}
          <p className="mt-6 text-xs leading-5 text-muted-foreground">
            Rayfin handles the application session. OneLake access is requested
            separately and remains delegated to your signed-in identity.
          </p>
        </div>
      </section>
    </main>
  );
}
