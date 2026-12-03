/**
 * Class gate (founder request 3 Dec 2026): the production sidebar must look like
 * the design system's SideRail, not drift back to a flat strip. Checks the
 * markers that make it the SideRail: a floating glass panel (rounded-sheet,
 * border-line-glass, shadow-float, no edge hairline), Talk to VIDYA drawn as
 * VIDYA's orb with a hint (no glyph inside), and the active row as an
 * accent-tint-strong pill in saffron-600 (no trailing dot).
 */

import { render } from '@testing-library/react';
import { Home, Library } from 'lucide-react';
import { ProductSideNav, type NavSection } from '@/components/shell/side-nav';
import { AppSidebar } from '@/components/app-sidebar';

jest.mock('@/components/shell/use-nav-access', () => ({
    useNavAccess: () => ({ staff: false, labs: false, sampark: false }),
}));
jest.mock('firebase/auth', () => ({ onAuthStateChanged: jest.fn(() => jest.fn()) }));
jest.mock('firebase/firestore', () => ({
    collection: jest.fn(), query: jest.fn(), where: jest.fn(), onSnapshot: jest.fn(() => jest.fn()),
}));
jest.mock('@/lib/firebase', () => ({ db: {}, auth: {} }));
jest.mock('next/navigation', () => ({ usePathname: () => '/lesson-plan', useRouter: () => ({ push: jest.fn() }) }));

const sections: NavSection[] = [
    { key: 'main', tier: 'primary', items: [
        { key: 'home', label: 'Home', icon: Home, href: '/' },
        { key: 'library', label: 'Library', icon: Library, href: '/library', active: true },
    ] },
];

describe('SideRail follows the design system', () => {
    it('is a floating glass panel, not a flat strip against the page edge', () => {
        render(<ProductSideNav label="X" brand="X" brandCompact="X" brandHref="/" sections={sections} collapsed={false} collapseLabel="c" expandLabel="e" />);
        const aside = document.querySelector('aside.side-nav') as HTMLElement;
        for (const cls of ['rounded-sheet', 'border-line-glass', 'shadow-float', 'bg-surface-chrome']) {
            expect(aside.className).toContain(cls);
        }
        expect(aside.className).not.toContain('border-r');
    });

    it('draws the active item as an accent-tint-strong pill in saffron-600, without a dot', () => {
        render(<ProductSideNav label="X" brand="X" brandCompact="X" brandHref="/" sections={sections} collapsed={false} collapseLabel="c" expandLabel="e" />);
        const active = document.querySelector('.nav-full a[aria-current="page"]') as HTMLElement;
        expect(active.className).toContain('bg-tint-accent-strong');
        expect(active.className).toContain('text-saffron-600');
        expect(active.querySelector('.bg-saffron-500')).toBeNull();
    });

    it('draws Talk to VIDYA as her orb with a hint, never a glyph inside', () => {
        render(<AppSidebar />);
        const btn = [...document.querySelectorAll('.nav-full button')].find((b) => /Talk to VIDYA/.test(b.textContent ?? '')) as HTMLElement;
        expect(btn).toBeTruthy();
        expect(btn.querySelector('svg')).toBeNull();
        expect((btn.querySelector('span[aria-hidden="true"]') as HTMLElement).style.background).toBe('var(--orb-resting)');
        expect(btn.textContent).toContain('Speak or type, any language');
    });
});
