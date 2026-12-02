/**
 * Class gate (founder bug 2026-12-02): the frequency cap changed from 4 to 12 a month, but the
 * refusal copy said "four times" in words. No user-facing refusal text may spell out the cap's
 * number: it reads the constant or stays number-free, so changing FREQUENCY_CAP can never leave a
 * screen showing a stale limit.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(__dirname, '..', '..', '..');
const FILES = [
    'components/sampark/labels.ts',
    'components/sampark/refusal-labels.ts',
    'lib/attendance/call-refusal-messages.ts',
    'lib/contact-policy/index.ts',
];
// A cap spelled as a literal number or number word next to "times"/"calls" in a string.
const HARD_CODED = /["'`][^"'`\n]*\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(routine\s+)?(times|calls)\b[^"'`\n]*["'`]/i;

describe('frequency-cap refusal copy never hard-codes the cap', () => {
    it.each(FILES)('%s', (file) => {
        const lines = readFileSync(join(SRC, file), 'utf8').split('\n').filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l));
        const offending = lines.filter((l) => HARD_CODED.test(l));
        expect(offending).toEqual([]);
    });
});
