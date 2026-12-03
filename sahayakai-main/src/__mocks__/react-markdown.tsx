/**
 * react-markdown is ESM-only and jest's CommonJS transform skips node_modules,
 * so any test that imports a component using it (the home answer card in
 * src/components/dashboard/dashboard-home.tsx) would fail to load. Rendering
 * Markdown is not under test anywhere; the text passes through unchanged.
 */
import type { ReactNode } from 'react';

export default function ReactMarkdown({ children }: { children?: ReactNode }) {
    return <>{children}</>;
}
